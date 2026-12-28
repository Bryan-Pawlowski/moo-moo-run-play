// the sound thread's end for the one-threaded build: the game's worker posts what it has mixed, and is told how much has been heard
class PageSound extends AudioWorkletProcessor {
  constructor() {
    super();
    this.size = 32768; this.a = new Float32Array(this.size * 2); this.w = 0; this.p = 0; this.said = 0; this.late = 0; this.dry = true; this.to = null;
    this.port.onmessage = (e) => {
      this.to = e.data.port;
      this.to.onmessage = (m) => { const a = m.data, k = (this.w % this.size) * 2, one = Math.min(a.length, this.a.length - k); this.a.set(a.subarray(0, one), k); if (one < a.length) this.a.set(a.subarray(one), 0); this.w += a.length >> 1; };
    };
  }
  process(_, out) {
    const l = out[0][0], r = out[0][1] ?? l, n = l.length, take = Math.min(this.w - this.p, n);
    for (let i = 0; i < take; i++) { const k = ((this.p + i) % this.size) * 2; l[i] = this.a[k]; r[i] = this.a[k + 1]; }
    this.p += take;
    if (take < n && !this.dry) this.late++; // it ran out: once for each time, not for each block
    this.dry = take < n;
    if (this.to && (this.p - this.said >= 512 || (this.dry && this.p > this.said))) { this.said = this.p; this.to.postMessage({ played: this.p >>> 0, late: this.late }); }
    return true;
  }
}
registerProcessor("page-sound", PageSound);
