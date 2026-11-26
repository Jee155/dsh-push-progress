/** Throttled state store: one snapshot, many SSE/UI subscribers. */
export class StateStore {
  constructor(initial, { minIntervalMs = 100 } = {}) {
    this.state = initial;
    this.listeners = new Set();
    this.timer = null;
    this.lastEmit = 0;
    this.minIntervalMs = minIntervalMs;
  }

  get() {
    return this.state;
  }

  set(next) {
    this.state = next;
    this._schedule();
    return next;
  }

  _schedule() {
    if (this.timer) return;
    const wait = Math.max(0, this.minIntervalMs - (Date.now() - this.lastEmit));
    this.timer = setTimeout(() => {
      this.timer = null;
      this.flush();
    }, wait);
    this.timer.unref?.();
  }

  flush() {
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    this.lastEmit = Date.now();
    for (const listener of [...this.listeners]) {
      try {
        listener(this.state);
      } catch {
        /* one broken stream must not stop the others */
      }
    }
  }

  subscribe(listener) {
    this.listeners.add(listener);
    try {
      listener(this.state);
    } catch {
      /* ignore */
    }
    return () => this.listeners.delete(listener);
  }

  dispose() {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    this.listeners.clear();
  }
}
