import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { basename, isAbsolute, resolve } from 'node:path';
import { ProgressParser } from './lib/progress.js';
import { buildPushArgv, startPush } from './lib/push.js';
import { StateStore } from './lib/store.js';

const execFileAsync = promisify(execFile);

const HEADER = 'x-dsh-git-push';
const STREAM_PATH = '/git-push/stream';
const CANCEL_PATH = '/git-push/cancel';
const RETRY_PATH = '/git-push/retry';
const STATE_PATH = '/git-push/state';
const PHASES = ['counting', 'compressing', 'writing', 'remote'];
const DEFAULT_TIMEOUT_MS = 10 * 60 * 1000;

export const inject = ['webServer', 'tools', 'systemPrompt', 'workingDirectory'];

const PUSH_PARAMETERS = {
  type: 'object',
  properties: {
    repo: {
      type: 'string',
      description:
        'Repository path: absolute, or relative to the session working directory. Defaults to the session working directory.',
    },
    remote: {
      type: 'string',
      description: 'Remote name to push to, for example origin. Omit to use the configured upstream.',
    },
    branch: {
      type: 'string',
      description: 'Branch or refspec to push. Requires remote.',
    },
    forceWithLease: {
      type: 'boolean',
      description: 'Push with --force-with-lease instead of a plain fast-forward push.',
    },
    setUpstream: {
      type: 'boolean',
      description: 'Push with --set-upstream to record the upstream branch.',
    },
  },
  additionalProperties: false,
};

function normalizeConfig(raw) {
  const r = raw && typeof raw === 'object' ? raw : {};
  return {
    gitPath: typeof r.gitPath === 'string' && r.gitPath.trim() ? r.gitPath.trim() : 'git',
    autoOpen: r.autoOpen !== false,
    maxLogLines: Number.isFinite(r.maxLogLines) ? Math.min(5000, Math.max(20, Math.floor(r.maxLogLines))) : 300,
    notifyAgentOnRetry: r.notifyAgentOnRetry !== false,
    runTimeoutMs: Number.isFinite(r.runTimeoutMs)
      ? Math.min(60 * 60 * 1000, Math.max(30_000, Math.floor(r.runTimeoutMs)))
      : DEFAULT_TIMEOUT_MS,
  };
}

function idleState(autoOpen) {
  return {
    version: 1,
    runId: null,
    status: 'idle',
    repo: null,
    repoName: null,
    branch: null,
    upstream: null,
    phase: null,
    percent: null,
    stages: PHASES.map((key) => ({ key, state: 'pending' })),
    objects: { done: 0, total: 0 },
    bytes: null,
    speed: null,
    etaSeconds: null,
    log: [],
    summary: [],
    error: null,
    cancelReason: null,
    upToDate: false,
    canCancel: false,
    canRetry: false,
    sessionId: null,
    autoOpen,
    startedAt: null,
    endedAt: null,
  };
}

function stageStates(phase, percent, status) {
  const index =
    status === 'idle' ? -1 : phase === 'finishing' ? PHASES.length : Math.max(0, PHASES.indexOf(phase));
  return PHASES.map((key, i) => {
    if (status === 'success') return { key, state: 'done' };
    if (status === 'failed' && i === Math.max(0, index)) return { key, state: 'failed' };
    if (status === 'canceled') return { key, state: i < index ? 'done' : 'pending' };
    if (i < index) return { key, state: 'done' };
    if (i === index) return { key, state: percent !== null && percent >= 100 ? 'done' : 'active' };
    return { key, state: 'pending' };
  });
}

function tailLine(log) {
  for (let i = log.length - 1; i >= 0; i -= 1) {
    const line = String(log[i] ?? '').trim();
    if (line) return line;
  }
  return null;
}

function cancelMessage(reason, timeoutMs) {
  switch (reason) {
    case 'timeout':
      return `Push timed out after ${Math.round(timeoutMs / 60000)} minutes.`;
    case 'disposed':
      return 'The push was canceled because the plugin was disabled.';
    case 'aborted':
      return 'The push was canceled together with the tool call.';
    default:
      return 'The git push was canceled by the user in the push panel.';
  }
}

function shortError(error) {
  const message = error instanceof Error ? error.message : String(error);
  return message.split('\n')[0].slice(0, 400);
}

export function apply(ctx, rawConfig) {
  const config = normalizeConfig(rawConfig);
  const store = new StateStore(idleState(config.autoOpen));
  const streams = new Set();
  let active = null;
  let lastRun = null;
  let runCounter = 0;

  async function gitText(args) {
    const { stdout } = await execFileAsync(config.gitPath, args, {
      windowsHide: true,
      timeout: 15000,
      maxBuffer: 4 * 1024 * 1024,
    });
    return stdout.trim();
  }

  async function resolveSpec(args, exec) {
    const input = args && typeof args === 'object' ? args : {};
    if (input.branch && !input.remote) throw new Error('`branch` requires `remote`.');

    let cwd;
    if (exec.agent) cwd = await ctx.workingDirectory.ensure(exec.agent, exec.signal);
    else cwd = ctx.workingDirectory.defaultDirectory;

    const requested =
      typeof input.repo === 'string' && input.repo.trim()
        ? isAbsolute(input.repo)
          ? input.repo
          : resolve(cwd, input.repo)
        : cwd;

    let top;
    try {
      top = await gitText(['-C', requested, 'rev-parse', '--show-toplevel']);
    } catch (error) {
      throw new Error(`Not a usable git repository: ${requested} (${shortError(error)})`);
    }

    const remote = typeof input.remote === 'string' && input.remote.trim() ? input.remote.trim() : null;
    const branch = typeof input.branch === 'string' && input.branch.trim() ? input.branch.trim() : null;
    const current = await gitText(['-C', top, 'symbolic-ref', '--short', 'HEAD']).catch(() => null);
    const upstream = current
      ? await gitText(['-C', top, 'rev-parse', '--abbrev-ref', '--symbolic-full-name', '@{u}']).catch(() => null)
      : null;
    const displayBranch = current || (await gitText(['-C', top, 'rev-parse', '--short', 'HEAD']).catch(() => null));

    return {
      repo: top,
      remote,
      branch,
      forceWithLease: input.forceWithLease === true,
      setUpstream: input.setUpstream === true,
      sessionId: exec.agent?.id ?? null,
      meta: { branch: displayBranch, upstream },
    };
  }

  function snapshotOf(run) {
    const parsed = run.parser.snapshot();
    const phase = parsed.phase ?? (run.status === 'running' ? 'counting' : null);
    const percent = parsed.percent;
    return {
      version: 1,
      runId: run.runId,
      status: run.status,
      repo: run.spec.repo,
      repoName: basename(run.spec.repo) || run.spec.repo,
      branch: run.spec.meta.branch,
      upstream: run.spec.meta.upstream,
      phase,
      percent,
      stages: stageStates(phase, percent, run.status),
      objects: parsed.objects,
      bytes: parsed.bytes,
      speed: parsed.speed,
      etaSeconds: parsed.etaSeconds,
      log: parsed.log,
      summary: parsed.summary,
      error: run.error ?? parsed.error,
      cancelReason: run.cancelReason ?? null,
      upToDate: parsed.upToDate,
      canCancel: run.status === 'running',
      canRetry: run.status === 'failed' || run.status === 'canceled',
      sessionId: run.spec.sessionId,
      autoOpen: config.autoOpen,
      startedAt: run.startedAt,
      endedAt: run.endedAt,
    };
  }

  function publish(run) {
    store.set(snapshotOf(run));
  }

  async function runPush(spec, signal) {
    if (active) throw new Error('A git push is already running; wait for it or cancel it first.');

    const run = {
      runId: `push-${++runCounter}`,
      spec,
      parser: new ProgressParser({ maxLogLines: config.maxLogLines }),
      startedAt: Date.now(),
      status: 'running',
      endedAt: null,
      error: null,
      cancelReason: null,
      process: null,
    };
    active = run;
    lastRun = run;
    publish(run);

    const argv = buildPushArgv({
      repo: spec.repo,
      remote: spec.remote,
      branch: spec.branch,
      forceWithLease: spec.forceWithLease,
      setUpstream: spec.setUpstream,
    });

    const proc = startPush({
      gitPath: config.gitPath,
      argv,
      cwd: spec.repo,
      env: {
        ...process.env,
        GIT_TERMINAL_PROMPT: '0',
        GIT_PROGRESS_DELAY: '0',
      },
      onStdout: (text) => {
        run.parser.feed(text);
        publish(run);
      },
      onStderr: (text) => {
        run.parser.feed(text);
        publish(run);
      },
    });
    run.process = proc;

    const onAbort = () => proc.cancel('aborted');
    if (signal) {
      if (signal.aborted) proc.cancel('aborted');
      else signal.addEventListener('abort', onAbort, { once: true });
    }
    const timeout = setTimeout(() => proc.cancel('timeout'), config.runTimeoutMs);
    timeout.unref?.();

    let result;
    try {
      result = await proc.done;
    } catch (error) {
      run.status = 'failed';
      run.error = shortError(error);
      run.endedAt = Date.now();
      active = null;
      publish(run);
      store.flush();
      throw error;
    } finally {
      clearTimeout(timeout);
      signal?.removeEventListener?.('abort', onAbort);
    }

    run.parser.flush();
    if (result.reason === 'timeout') {
      run.status = 'failed';
      run.cancelReason = 'timeout';
      run.error = cancelMessage('timeout', config.runTimeoutMs);
    } else if (result.reason) {
      run.status = 'canceled';
      run.cancelReason = result.reason;
      run.error = cancelMessage(result.reason, config.runTimeoutMs);
    } else if (result.code === 0) {
      run.status = 'success';
    } else {
      run.status = 'failed';
      run.error =
        run.parser.error ?? tailLine(run.parser.log) ?? `git push exited with code ${result.code ?? 'unknown'}`;
    }
    run.endedAt = Date.now();
    active = null;
    publish(run);
    store.flush();

    return {
      status: run.status,
      spec: run.spec,
      parser: run.parser,
      error: run.error,
      code: result.code,
      signal: result.signal,
      canceled: Boolean(result.reason),
    };
  }

  function formatSuccess(result) {
    const lines = [
      `Pushed ${result.spec.repo}${result.spec.meta.branch ? ` (${result.spec.meta.branch})` : ''} successfully.`,
    ];
    if (result.parser.upToDate) lines.push('Everything up-to-date.');
    const summary = result.parser.summary.slice(-4);
    if (summary.length) lines.push(...summary);
    return lines.join('\n');
  }

  function formatFailure(result) {
    const head = `git push failed (${result.status}).`;
    const tail = result.parser.log.slice(-20).join('\n');
    return [head, result.error || 'Unknown error.', tail].filter(Boolean).join('\n');
  }

  async function notifyAgent(result) {
    if (!config.notifyAgentOnRetry || !result.spec.sessionId) return;
    const agents = ctx.get('agents');
    if (!agents) return;
    const agent = agents.get(result.spec.sessionId);
    if (!agent) return;
    const label = `${result.spec.repo}${result.spec.meta.branch ? ` (${result.spec.meta.branch})` : ''}`;
    const text =
      result.status === 'success'
        ? `[git-push panel] The user retried the push from the progress panel and it succeeded: ${label}.`
        : `[git-push panel] The user retried the push from the progress panel and it still failed: ${label}. Error: ${
            result.error || 'unknown'
          }`;
    try {
      const id = `git-push-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
      await agent.followup({ id, role: 'user', content: [{ type: 'text', text }], source: { kind: 'user' } });
    } catch (error) {
      ctx.logger?.warn?.('git-push-visualizer: could not notify the agent', error);
    }
  }

  function authorized(req) {
    return req.headers?.[HEADER] === '1';
  }

  function sendJson(res, status, value) {
    const body = JSON.stringify(value);
    res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
    res.end(body);
  }

  function forbidden(res) {
    res.writeHead(403, { 'content-type': 'text/plain; charset=utf-8' });
    res.end('forbidden');
  }

  function methodNotAllowed(res) {
    res.writeHead(405, { allow: 'POST' });
    res.end();
  }

  function readBody(req) {
    return new Promise((resolveBody) => {
      let data = '';
      req.on('data', (chunk) => {
        data += chunk;
        if (data.length > 64 * 1024) {
          data = '';
          req.destroy();
          resolveBody({});
        }
      });
      req.on('end', () => {
        if (!data) return resolveBody({});
        try {
          resolveBody(JSON.parse(data));
        } catch {
          resolveBody({});
        }
      });
      req.on('error', () => resolveBody({}));
    });
  }

  function openStream(req, res) {
    if (!authorized(req)) return forbidden(res);
    res.writeHead(200, {
      'content-type': 'text/event-stream; charset=utf-8',
      'cache-control': 'no-cache, no-transform',
      connection: 'keep-alive',
      'x-accel-buffering': 'no',
    });
    res.write('retry: 2000\n\n');
    const send = (state) => {
      if (res.writableEnded) return;
      try {
        res.write(`data: ${JSON.stringify(state)}\n\n`);
      } catch {
        /* stream is going away */
      }
    };
    const unsubscribe = store.subscribe(send);
    const ping = setInterval(() => {
      if (!res.writableEnded) res.write(': ping\n\n');
    }, 15000);
    ping.unref?.();
    streams.add(res);
    const cleanup = () => {
      clearInterval(ping);
      unsubscribe();
      streams.delete(res);
    };
    req.on('close', cleanup);
    res.on('close', cleanup);
  }

  async function handleCancel(req, res) {
    if (!authorized(req)) return forbidden(res);
    if (req.method !== 'POST') return methodNotAllowed(res);
    const body = await readBody(req);
    const run = active;
    if (!run) return sendJson(res, 409, { ok: false, error: 'no active push' });
    if (body.runId && body.runId !== run.runId) return sendJson(res, 409, { ok: false, error: 'run mismatch' });
    run.process?.cancel('user');
    return sendJson(res, 200, { ok: true, runId: run.runId });
  }

  async function handleRetry(req, res) {
    if (!authorized(req)) return forbidden(res);
    if (req.method !== 'POST') return methodNotAllowed(res);
    const body = await readBody(req);
    if (active) return sendJson(res, 409, { ok: false, error: 'push already running' });
    const previous = lastRun;
    if (!previous || (previous.status !== 'failed' && previous.status !== 'canceled')) {
      return sendJson(res, 409, { ok: false, error: 'nothing to retry' });
    }
    if (body.runId && body.runId !== previous.runId) return sendJson(res, 409, { ok: false, error: 'run mismatch' });
    sendJson(res, 200, { ok: true, runId: previous.runId });
    void (async () => {
      try {
        const result = await runPush(previous.spec, null);
        await notifyAgent(result);
      } catch (error) {
        ctx.logger?.warn?.('git-push-visualizer: retry failed', error);
      }
    })();
  }

  ctx.effect(() =>
    ctx.systemPrompt.section({
      name: 'git-push-visualizer',
      order: 400,
      text:
        'Git push: when you need to push commits, prefer the `git_push` tool over a shell `git push`. It shows live ' +
        'progress in the DSH push panel and lets the user cancel or retry. Use a shell push only when the tool cannot ' +
        'express the operation, for example pushing tags.',
    }),
  );

  ctx.effect(() =>
    ctx.tools.register({
      name: 'git_push',
      description:
        'Push a Git repository branch to its remote and show live progress in the DSH push panel. Use this instead of ' +
        'running `git push` in a shell. Defaults to the session working directory, the current branch, and its ' +
        'configured upstream.',
      parameters: PUSH_PARAMETERS,
      output: {
        schema: { type: 'string' },
        render: (_args, value) => [{ type: 'text', text: typeof value === 'string' ? value : String(value) }],
      },
      isConcurrencySafe: () => false,
      async execute(args, exec) {
        if (active) throw new Error('A git push is already running; wait for it or cancel it first.');
        const spec = await resolveSpec(args, exec);
        const result = await runPush(spec, exec.signal);
        if (result.status === 'success') return formatSuccess(result);
        throw new Error(formatFailure(result));
      },
    }),
  );

  ctx.effect(() => ctx.webServer.register({ kind: 'exact', path: STREAM_PATH, handler: openStream }));
  ctx.effect(() => ctx.webServer.register({ kind: 'exact', path: CANCEL_PATH, handler: handleCancel }));
  ctx.effect(() => ctx.webServer.register({ kind: 'exact', path: RETRY_PATH, handler: handleRetry }));
  ctx.effect(() =>
    ctx.webServer.register({
      kind: 'exact',
      path: STATE_PATH,
      handler(req, res) {
        if (!authorized(req)) return forbidden(res);
        return sendJson(res, 200, store.get());
      },
    }),
  );

  ctx.effect(() => () => {
    const run = active;
    active = null;
    run?.process?.cancel('dispose');
    for (const res of streams) {
      try {
        res.end();
      } catch {
        /* ignore */
      }
    }
    streams.clear();
    store.dispose();
  });
}
