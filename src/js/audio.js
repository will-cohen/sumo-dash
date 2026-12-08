// Synthesized sound effects: Web Audio oscillators, no asset files.
export class Sound {
  constructor() {
    this.muted = localStorage.getItem("muted") === "1";
    this.ctx = null;
  }

  // Browsers only allow audio after a user gesture
  unlock() {
    this.ctx ??= new AudioContext();
    if (this.ctx.state === "suspended") this.ctx.resume();
  }

  toggle() {
    this.muted = !this.muted;
    localStorage.setItem("muted", this.muted ? "1" : "0");
  }

  tone(freq, endFreq, start, duration, gain, type = "square") {
    const t = this.ctx.currentTime + start;
    const osc = this.ctx.createOscillator();
    const env = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    osc.frequency.exponentialRampToValueAtTime(endFreq, t + duration);
    env.gain.setValueAtTime(gain, t);
    env.gain.exponentialRampToValueAtTime(0.0001, t + duration);
    osc.connect(env).connect(this.ctx.destination);
    osc.start(t);
    osc.stop(t + duration);
  }

  play(event, { power = 0, impact = 0 } = {}) {
    if (this.muted || this.ctx?.state !== "running") return;
    if (event === "dash") this.tone(300 + 500 * power, 600 + 800 * power, 0, 0.08, 0.05);
    else if (event === "hit") this.tone(140, 45, 0, 0.18, Math.min(0.1 + impact / 1000, 0.6), "sine");
    else if (event === "win") [523, 659, 784, 1047].forEach((f, i) => this.tone(f, f, i * 0.11, 0.2, 0.08, "triangle"));
  }
}
