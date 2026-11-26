import test from 'node:test';
import assert from 'node:assert/strict';
import { ProgressParser } from '../lib/progress.js';

const FULL = [
  'Enumerating objects: 17, done.',
  'Counting objects: 100% (17/17), done.',
  'Delta compression using up to 16 threads',
  'Compressing objects: 100% (9/9), done.',
  'Writing objects:  47% (8/17), 1.20 MiB | 1.10 MiB/s',
  'Writing objects: 100% (17/17), 2.40 MiB | 1.30 MiB/s, done.',
  'remote: Resolving deltas: 100% (2/2), completed with 2 local objects.',
  'To github.com:jzq1557/demo.git',
  '   abc1234..def5678  main -> main',
].join('\r\n');
const ALL = `${FULL}\r\n`;

test('parses a full successful push', () => {
  const parser = new ProgressParser();
  parser.feed(ALL);
  parser.flush();
  const snap = parser.snapshot();

  assert.equal(snap.phase, 'finishing');
  assert.equal(snap.percent, 100);
  assert.equal(snap.objects.done, 17);
  assert.equal(snap.objects.total, 17);
  assert.equal(snap.bytes, '2.40 MiB');
  assert.equal(snap.speed, '1.30 MiB/s');
  assert.equal(snap.error, null);
  assert.equal(snap.upToDate, false);
  assert.deepEqual(snap.summary, ['To github.com:jzq1557/demo.git', '   abc1234..def5678  main -> main']);
  assert.ok(snap.log.some((line) => line.includes('remote: Resolving deltas')));
});

test('handles carriage-return progress updates and chunk splits', () => {
  const parser = new ProgressParser();
  parser.feed('Enumerating objects: 20, done.\r\nCounting objects: 100% (20/20), done.\r\n');
  parser.feed('Writing objects:  25% (5/20), 512.0 KiB | 1.00 MiB/s\r');
  assert.equal(parser.snapshot().percent, 25);
  parser.feed('Writing objects:  50% (10/20), 1.00 MiB |');
  parser.feed(' 1.00 MiB/s\rWriting objects: 100% (20/20), 2.00 MiB | 1.00 MiB/s, done.\r\n');
  const snap = parser.snapshot();
  assert.equal(snap.phase, 'writing');
  assert.equal(snap.percent, 100);
  assert.equal(snap.bytes, '2.00 MiB');
  assert.equal(snap.speed, '1.00 MiB/s');
});

test('estimates remaining time from object progress', () => {
  const parser = new ProgressParser();
  const t0 = Date.now();
  parser.feed('Writing objects: 50% (10/20), 1.00 MiB | 1.00 MiB/s\r\n');
  const snap = parser.snapshot(t0 + 4000);
  assert.ok(snap.etaSeconds >= 2 && snap.etaSeconds <= 6, `eta=${snap.etaSeconds}`);
});

test('records a rejected push as an error', () => {
  const parser = new ProgressParser();
  parser.feed(
    [
      '! [rejected]        main -> main (fetch first)',
      "error: failed to push some refs to 'github.com:jzq1557/demo.git'",
      'hint: Updates were rejected because the remote contains work that you do not have locally.',
    ].join('\n'),
  );
  const snap = parser.snapshot();
  assert.match(snap.error, /rejected/);
});

test('records a fatal authentication error', () => {
  const parser = new ProgressParser();
  parser.feed("fatal: Authentication failed for 'https://github.com/jzq1557/demo.git/'\n");
  assert.match(parser.snapshot().error, /Authentication failed/);
});

test('detects an up-to-date push', () => {
  const parser = new ProgressParser();
  parser.feed('Everything up-to-date\r\n');
  const snap = parser.snapshot();
  assert.equal(snap.upToDate, true);
  assert.equal(snap.phase, 'finishing');
  assert.deepEqual(snap.summary, ['Everything up-to-date']);
});

test('caps the retained raw log', () => {
  const parser = new ProgressParser({ maxLogLines: 20 });
  for (let i = 0; i < 60; i += 1) parser.feed(`line ${i}\r\n`);
  assert.equal(parser.log.length, 20);
  assert.equal(parser.log.at(-1), 'line 59');
});
