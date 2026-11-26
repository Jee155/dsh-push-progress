/**
 * Parses git push stderr into a small, renderer-friendly progress model.
 *
 * git writes progress with a carriage return, e.g.
 *   Writing objects:  47% (8/17), 1.20 MiB | 1.10 MiB/s\r
 * so every segment has to be handled individually while keeping a tail for
 * lines split across chunks.
 */

export const PHASE_ORDER = ['counting', 'compressing', 'writing', 'remote', 'finishing'];

const RE_ENUMERATING = /^Enumerating objects:\s*(\d+)(?:,\s*done\.?)?\s*$/;
const RE_OBJECTS =
  /^(Counting|Compressing|Writing) objects:\s+(\d+)%\s*\((\d+)\/(\d+)\)(?:,\s*([\d.]+\s*[KMGTPE]?i?B))?(?:\s*\|\s*([\d.]+\s*[KMGTPE]?i?B\/s))?(?:,\s*done\.?)?\s*$/;
const RE_REMOTE =
  /^remote:\s*(Counting objects|Compressing objects|Resolving deltas):\s+(\d+)%\s*\((\d+)\/(\d+)\)/;
const RE_UP_TO_DATE = /^Everything up-to-date\s*$/;
const RE_TO = /^To\s+\S/;
const RE_REF = /^\s*(?:[+*!-]\s+)?(.+?)\s+(\S+)\s+->\s+(\S+)\s*$/;
const RE_ERROR = /^(?:remote:\s*)?(error|fatal):\s*(.+)$/i;
const RE_REJECTED = /^!\s+\[rejected\]/i;
const RE_REMOTE_PROBLEM = /^remote:\s+.*(?:denied|permission|not found|rejected|error)/i;

export class ProgressParser {
  constructor({ maxLogLines = 300, maxSummary = 10 } = {}) {
    this.maxLogLines = Math.max(20, Math.min(5000, Math.floor(maxLogLines) || 300));
    this.maxSummary = Math.max(1, Math.floor(maxSummary) || 10);
    this.buffer = '';
    this.phase = null;
    this.percent = null;
    this.objects = { done: 0, total: 0 };
    this.bytes = null;
    this.speed = null;
    this.log = [];
    this.summary = [];
    this.error = null;
    this.upToDate = false;
    this.writingStartedAt = 0;
  }

  feed(chunk) {
    if (!chunk) return;
    this.buffer += chunk;
    const parts = this.buffer.split(/\r\n|\r|\n/);
    this.buffer = parts.pop() ?? '';
    for (const part of parts) this._handleLine(part);
  }

  flush() {
    if (!this.buffer) return;
    const rest = this.buffer;
    this.buffer = '';
    this._handleLine(rest);
  }

  snapshot(now = Date.now()) {
    return {
      phase: this.phase,
      percent: this.percent,
      objects: { done: this.objects.done, total: this.objects.total },
      bytes: this.bytes,
      speed: this.speed,
      etaSeconds: this._etaSeconds(now),
      log: this.log.slice(),
      summary: this.summary.slice(),
      error: this.error,
      upToDate: this.upToDate,
    };
  }

  _advance(phase) {
    const next = PHASE_ORDER.indexOf(phase);
    const current = this.phase ? PHASE_ORDER.indexOf(this.phase) : -1;
    if (next > current) this.phase = phase;
  }

  _etaSeconds(now) {
    if (this.phase !== 'writing' || !this.writingStartedAt) return null;
    const { done, total } = this.objects;
    if (!total || done <= 0 || done >= total) return null;
    const elapsed = (now - this.writingStartedAt) / 1000;
    if (elapsed < 0.4) return null;
    return Math.max(1, Math.round((elapsed * (total - done)) / done));
  }

  _pushSummary(line) {
    this.summary.push(line);
    if (this.summary.length > this.maxSummary) {
      this.summary.splice(0, this.summary.length - this.maxSummary);
    }
  }

  _log(line) {
    this.log.push(line);
    if (this.log.length > this.maxLogLines) {
      this.log.splice(0, this.log.length - this.maxLogLines);
    }
  }

  _handleLine(raw) {
    const line = raw.replace(/\s+$/, '');
    if (!line) return;
    this._log(line);

    if (RE_ERROR.test(line) || RE_REJECTED.test(line) || RE_REMOTE_PROBLEM.test(line)) {
      if (!this.error) this.error = line;
      return;
    }

    const enumerated = RE_ENUMERATING.exec(line);
    if (enumerated) {
      this._advance('counting');
      this.objects.total = Number(enumerated[1]);
      return;
    }

    const objects = RE_OBJECTS.exec(line);
    if (objects) {
      const phase =
        objects[1] === 'Counting' ? 'counting' : objects[1] === 'Compressing' ? 'compressing' : 'writing';
      this._advance(phase);
      this.percent = Number(objects[2]);
      this.objects = { done: Number(objects[3]), total: Number(objects[4]) };
      if (phase === 'writing') {
        if (!this.writingStartedAt) this.writingStartedAt = Date.now();
        if (objects[5]) this.bytes = objects[5].trim();
        if (objects[6]) this.speed = objects[6].trim();
      }
      return;
    }

    const remote = RE_REMOTE.exec(line);
    if (remote) {
      this._advance('remote');
      this.percent = Number(remote[2]);
      return;
    }

    if (RE_UP_TO_DATE.test(line)) {
      this._advance('finishing');
      this.upToDate = true;
      this._pushSummary(line);
      return;
    }

    if (RE_TO.test(line)) {
      this._advance('finishing');
      this._pushSummary(line);
      return;
    }

    if (RE_REF.test(line)) {
      this._advance('finishing');
      this._pushSummary(line);
    }
  }
}
