import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buildPushArgv, startPush } from '../lib/push.js';

const ENV = {
  ...process.env,
  GIT_TERMINAL_PROMPT: '0',
  GIT_PROGRESS_DELAY: '0',
};

function git(cwd, args) {
  return execFileSync('git', args, {
    cwd,
    encoding: 'utf8',
    windowsHide: true,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
}

function makeFixture() {
  const root = mkdtempSync(join(tmpdir(), 'gpv-test-'));
  const remote = join(root, 'remote.git');
  git(root, ['init', '--bare', '-q', remote]);
  const work = join(root, 'work');
  mkdirSync(work);
  git(work, ['init', '-q']);
  git(work, ['config', 'user.email', 'test@example.com']);
  git(work, ['config', 'user.name', 'Test Writer']);
  git(work, ['config', 'commit.gpgsign', 'false']);
  git(work, ['config', 'push.autoSetupRemote', 'true']);
  writeFileSync(join(work, 'a.txt'), 'hello\n');
  git(work, ['add', 'a.txt']);
  git(work, ['commit', '-q', '-m', 'initial']);
  git(work, ['remote', 'add', 'origin', remote]);
  return { root, remote, work };
}

function pushOnce(work) {
  let log = '';
  const proc = startPush({
    argv: buildPushArgv({ repo: work }),
    cwd: work,
    env: ENV,
    onStderr: (text) => {
      log += text;
    },
  });
  return { proc, log: () => log };
}

test('buildPushArgv builds the expected command', () => {
  assert.deepEqual(buildPushArgv({ repo: 'C:/r' }), ['-C', 'C:/r', 'push', '--progress']);
  assert.deepEqual(
    buildPushArgv({ repo: 'C:/r', remote: 'origin', branch: 'main', forceWithLease: true, setUpstream: true }),
    ['-C', 'C:/r', 'push', '--progress', '--force-with-lease', '--set-upstream', 'origin', 'main'],
  );
});

test('pushes to a local bare remote', async () => {
  const fixture = makeFixture();
  try {
    const { proc, log } = pushOnce(fixture.work);
    const result = await proc.done;
    assert.equal(result.code, 0);
    assert.equal(result.canceled, false);
    assert.match(log(), /To /);
  } finally {
    rmSync(fixture.root, { recursive: true, force: true, maxRetries: 5 });
  }
});

test('reports a rejected non-fast-forward push', async () => {
  const fixture = makeFixture();
  try {
    const first = pushOnce(fixture.work);
    assert.equal((await first.proc.done).code, 0);

    git(fixture.work, ['commit', '--amend', '-q', '-m', 'rewritten']);
    const second = pushOnce(fixture.work);
    const result = await second.proc.done;
    assert.notEqual(result.code, 0);
    assert.match(second.log(), /rejected|failed to push|non-fast-forward/);
  } finally {
    rmSync(fixture.root, { recursive: true, force: true, maxRetries: 5 });
  }
});

test('cancels an in-flight push and kills the process tree', async () => {
  const fixture = makeFixture();
  try {
    writeFileSync(join(fixture.remote, 'hooks', 'pre-receive'), '#!/bin/sh\nsleep 8\nexit 0\n', { mode: 0o755 });

    const { proc } = pushOnce(fixture.work);
    await new Promise((resolve) => setTimeout(resolve, 1200));
    proc.cancel('user');
    const result = await proc.done;
    assert.equal(result.canceled, true);
    assert.equal(result.reason, 'user');
  } finally {
    rmSync(fixture.root, { recursive: true, force: true, maxRetries: 5 });
  }
});
