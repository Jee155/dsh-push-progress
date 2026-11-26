import { execFile, spawn } from 'node:child_process';

/** Builds `git -C <repo> push --progress ...`. */
export function buildPushArgv({ repo, remote, branch, forceWithLease, setUpstream }) {
  if (!repo) throw new Error('repo is required');
  const argv = ['-C', repo, 'push', '--progress'];
  if (forceWithLease) argv.push('--force-with-lease');
  if (setUpstream) argv.push('--set-upstream');
  if (remote) argv.push(remote);
  if (branch) argv.push(branch);
  return argv;
}

/** Kills a process and, on Windows, its whole child tree (git-remote-*, ssh). */
export function killProcessTree(pid) {
  if (!pid) return;
  if (process.platform === 'win32') {
    // taskkill must walk the tree while the parent still exists, so do not
    // SIGKILL the parent first: the children would be reparented and survive.
    execFile('taskkill', ['/PID', String(pid), '/T', '/F'], { windowsHide: true }, () => {});
    const fallback = setTimeout(() => {
      try {
        process.kill(pid, 'SIGKILL');
      } catch {
        /* already gone */
      }
    }, 1500);
    fallback.unref?.();
    return;
  }
  try {
    process.kill(pid, 'SIGTERM');
  } catch {
    /* already gone */
  }
}

/**
 * Starts one git push. Resolves with the exit facts; never rejects for a
 * non-zero exit (that is a normal push failure).
 */
export function startPush({ gitPath = 'git', argv, cwd, env, onStdout, onStderr }) {
  const child = spawn(gitPath, argv, {
    cwd,
    env,
    windowsHide: true,
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  let cancelReason = null;
  let finished = false;

  const done = new Promise((resolve, reject) => {
    child.once('error', reject);
    child.once('close', (code, signal) => {
      finished = true;
      resolve({ code, signal, canceled: cancelReason !== null, reason: cancelReason });
    });
  });

  child.stdout?.setEncoding('utf8');
  child.stderr?.setEncoding('utf8');
  child.stdout?.on('data', (text) => onStdout?.(text));
  child.stderr?.on('data', (text) => onStderr?.(text));

  return {
    pid: child.pid,
    done,
    cancel(reason = 'user') {
      if (finished || cancelReason !== null) return;
      cancelReason = reason;
      killProcessTree(child.pid);
    },
  };
}
