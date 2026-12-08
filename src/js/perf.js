// Opt-in frame profiler (?perf). Summaries every 10s go to the console and window.__perf.
const WINDOW_MS = 10000;
const FRAMES = 1200;

export class Perf {
  constructor() {
    this.frames = new Float64Array(FRAMES);
    this.count = 0;
    this.spans = { physics: 0, render: 0, net: 0 };
    this.latency = [];
    this.releasedAt = null;
    this.last = this.started = performance.now();
    this.text = "";
  }

  // Add the elapsed time since t0 to a named span
  add(name, t0) {
    this.spans[name] += performance.now() - t0;
  }

  // A dash fired from the pointer release at `at` (event timeStamp)
  input(at) {
    this.releasedAt = at;
  }

  frame(now) {
    if (this.count < FRAMES) this.frames[this.count++] = now - this.last;
    this.last = now;
    if (now - this.started >= WINDOW_MS) this.summarize(now);
  }

  // Called after a frame is drawn: closes any outstanding input latency sample
  rendered() {
    if (this.releasedAt === null) return;
    this.latency.push(performance.now() - this.releasedAt);
    this.releasedAt = null;
  }

  summarize(now) {
    const n = this.count;
    const sorted = this.frames.slice(0, n).sort();
    const round = (v) => Math.round(v * 100) / 100;
    const perFrame = (v) => round(v / n);
    const summary = {
      fps: round(n * 1000 / (now - this.started)),
      frameP95: round(sorted[Math.floor(n * 0.95)] ?? 0),
      frameMax: round(sorted[n - 1] ?? 0),
      physicsMs: perFrame(this.spans.physics),
      renderMs: perFrame(this.spans.render),
      netMs: perFrame(this.spans.net),
      inputMs: this.latency.length ? round(Math.max(...this.latency)) : null,
      heapMB: performance.memory ? round(performance.memory.usedJSHeapSize / 1048576) : null,
    };
    (window.__perf ??= []).push(summary);
    console.log("[perf]", summary);
    this.text = `p95 ${summary.frameP95}ms | phys ${summary.physicsMs} | draw ${summary.renderMs} | net ${summary.netMs}` +
      ` | input ${summary.inputMs ?? "-"}ms | heap ${summary.heapMB ?? "-"}MB`;
    this.count = 0;
    this.spans = { physics: 0, render: 0, net: 0 };
    this.latency = [];
    this.started = now;
  }
}
