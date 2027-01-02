// the game's main worker, started through this file: it keeps a load going when the browser forgets to answer, and tells the page once a second how far it is.
// Seen on a phone: the engine lets three frames wait for "the graphics have finished"; when that answer never came, the page went black without a word
const h = { type: "page_health", frames: 0, inside: false, sent: 0, done: 0, forced: 0, read: 0, error: "", lost: "" };
const devices = new WeakMap(); // by their queue
const born = performance.now(), tell = () => self.postMessage({ ...h });
// the game says why just before it stops: the page shows it, for a photo of the message has to name the cause
for (const k of ["error", "log"]) { const was = console[k].bind(console); console[k] = (...a) => { was(...a); const t = String(a[0]); if (!h.why && t.includes("assert triggered: ")) { h.why = t.slice(t.indexOf("assert triggered: ") + 18).replace(/[^ ']*[\\/]/g, "").slice(0, 220); tell(); } }; }
// photo mode: the picture is copied right after the graphics card was told to draw it: a moment later the browser has put it on screen and taken it away
let shoot = false, canvas = null, drawn = false, copy = null;
self.addEventListener("message", (e) => { if (e.data?.type === "page_shoot") shoot = true; });
if (self.OffscreenCanvas) { const o = OffscreenCanvas.prototype.getContext; OffscreenCanvas.prototype.getContext = function (k, ...a) { if (k === "webgpu") canvas = this; return o.call(this, k, ...a); }; }
if (self.GPUCanvasContext) { const c = GPUCanvasContext.prototype, now = c.getCurrentTexture; c.getCurrentTexture = function () { drawn = true; return now.call(this); }; }
const copyIt = () => {
  try {
    copy ??= new OffscreenCanvas(canvas.width, canvas.height);
    copy.getContext("2d", { alpha: false }).drawImage(canvas, 0, 0);
  } catch (e) { shoot = false; copy = null; self.postMessage({ type: "page_photo", error: String(e?.message || e) }); }
};
const take = () => {
  if (!copy) return; // this frame drew nothing on screen: the next one
  const c = copy; shoot = false; copy = null;
  c.convertToBlob({ type: "image/png" }).then((blob) => self.postMessage({ type: "page_photo", blob }), (e) => self.postMessage({ type: "page_photo", error: String(e?.message || e) }));
};
const raf = self.requestAnimationFrame?.bind(self);
if (raf) self.requestAnimationFrame = (f) => {
  let ran = false;
  const go = async (t) => { if (ran) return; ran = true; h.inside = true; drawn = false; try { await f(t); if (shoot && canvas) take(); } finally { h.inside = false; h.frames++; pour(); } };
  if (performance.now() - born < 180000) setTimeout(() => { if (!ran) { h.forced++; go(performance.now()); } }, 1000); // while it loads: a frame the browser never calls is called all the same
  return raf(go);
};
if (self.GPUQueue) {
  const q = GPUQueue.prototype, finished = q.onSubmittedWorkDone, submit = q.submit;
  // some browsers never say it at all (DuckDuckGo on an iPhone, by its reports): three seconds each time was one picture a second and no sound. A small buffer that comes back says the same thing,
  // and where neither was ever heard there is no more waiting for them than a few frames. A browser that has answered once is only busy: frames piled up behind a busy card are what a tablet has no memory for
  let since = 0, readBack = false; // since: when the oldest question without an answer was asked
  const other = async (queue) => {
    const d = devices.get(queue); if (!d) return new Promise(() => {});
    const b = d.createBuffer({ size: 4, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST });
    queue.writeBuffer(b, 0, new Uint32Array(1)); submit.call(queue, []);
    await b.mapAsync(GPUMapMode.READ); b.destroy(); readBack = true;
  };
  q.submit = function (...a) { submit.apply(this, a); if (shoot && canvas && drawn) copyIt(); };
  q.onSubmittedWorkDone = function () {
    h.sent++;
    const t = performance.now(); since ||= t;
    const deaf = t - since > 2500; // as long as it answers, only its word counts
    return new Promise((yes, no) => {
      const quiet = readBack || h.done ? 0 : t - since;
      const late = setTimeout(() => { h.forced++; yes(); }, quiet > 40000 ? 50 : quiet > 8000 ? 500 : 3000);
      finished.call(this).then(() => { h.done++; since = 0; clearTimeout(late); yes(); }, (e) => { clearTimeout(late); no(e); });
      if (deaf) other(this).then(() => { h.read++; clearTimeout(late); yes(); }, () => {});
    });
  };
}
if (self.GPUAdapter) {
  const a = GPUAdapter.prototype, ask = a.requestDevice;
  a.requestDevice = async function (d) {
    const v = await ask.call(this, d); devices.set(v.queue, v);
    v.lost.then((i) => { if (i.reason !== "destroyed") { h.lost = (i.message || i.reason || "unknown").slice(0, 120); tell(); } });
    const enc = v.createCommandEncoder; // Safari throws here once its graphics process is gone, before it says that the device is lost
    v.createCommandEncoder = function (...x) { try { return enc.apply(this, x); } catch (e) { h.lost ||= "no encoder, " + String(e?.message || e).slice(0, 100); tell(); throw e; } };
    v.addEventListener("uncapturederror", (e) => { h.error ||= e.error.message.slice(0, 160); });
    return v;
  };
}
// the one-threaded build shares no memory with the sound thread: the game leaves its mix in a ring of its own (web_page.c), and after every frame what is new goes to page_sound.js
let mem = null, ring = null;
{ const M = WebAssembly.Memory; WebAssembly.Memory = class extends M { constructor(d) { super(d); if (!d.shared) mem = this; } }; }
self.addEventListener("message", (e) => {
  if (e.data?.type !== "page_sound" || !mem) return;
  const d = e.data, st = () => new Uint32Array(mem.buffer, d.state, 3); // the memory may have grown: a fresh view each time
  ring = { ...d, st, sent: st()[1], base: st()[2], late: 0, calm: performance.now() };
  d.port.onmessage = (m) => {
    const s = st(), t = performance.now(); s[1] = m.data.played;
    if (m.data.late > ring.late) { ring.late = h.late = m.data.late; ring.calm = t; s[2] = Math.min(s[2] + (ring.base >> 2), ring.base * 2); } // it ran dry: keep more in hand
    else if (t - ring.calm > 20000 && s[2] > ring.base) { ring.calm = t; s[2] = Math.max(ring.base, s[2] - (ring.base >> 3)); }
  };
  pour();
});
const pour = () => {
  if (!ring) return;
  const w = ring.st()[0], n = (w - ring.sent) >>> 0; if (!n) return;
  const f = new Float32Array(mem.buffer, ring.ring, ring.capacity * 2), pcm = new Float32Array(n * 2), a = (ring.sent % ring.capacity) * 2, one = Math.min(n * 2, f.length - a);
  pcm.set(f.subarray(a, a + one)); if (one < n * 2) pcm.set(f.subarray(0, n * 2 - one), one);
  ring.sent = w; ring.port.postMessage(pcm, [pcm.buffer]);
};
setInterval(tell, 1000);
