// the game's main worker, started through this file: it keeps a load going when the browser forgets to answer, and tells the page once a second how far it is.
// Seen on a phone: the engine lets three frames wait for "the graphics have finished"; when that answer never came, the page went black without a word
const h = { type: "moo_health", frames: 0, inside: false, sent: 0, done: 0, forced: 0, error: "", lost: "" };
const born = performance.now(), tell = () => self.postMessage({ ...h });
// photo mode: the picture is copied right after the graphics card was told to draw it: a moment later the browser has put it on screen and taken it away
let shoot = false, canvas = null, drawn = false, copy = null;
self.addEventListener("message", (e) => { if (e.data?.type === "moo_shoot") shoot = true; });
if (self.OffscreenCanvas) { const o = OffscreenCanvas.prototype.getContext; OffscreenCanvas.prototype.getContext = function (k, ...a) { if (k === "webgpu") canvas = this; return o.call(this, k, ...a); }; }
if (self.GPUCanvasContext) { const c = GPUCanvasContext.prototype, now = c.getCurrentTexture; c.getCurrentTexture = function () { drawn = true; return now.call(this); }; }
const copyIt = () => {
  try {
    copy ??= new OffscreenCanvas(canvas.width, canvas.height);
    copy.getContext("2d", { alpha: false }).drawImage(canvas, 0, 0);
  } catch (e) { shoot = false; copy = null; self.postMessage({ type: "moo_photo", error: String(e?.message || e) }); }
};
const take = () => {
  if (!copy) return; // this frame drew nothing on screen: the next one
  const c = copy; shoot = false; copy = null;
  c.convertToBlob({ type: "image/png" }).then((blob) => self.postMessage({ type: "moo_photo", blob }), (e) => self.postMessage({ type: "moo_photo", error: String(e?.message || e) }));
};
const raf = self.requestAnimationFrame?.bind(self);
if (raf) self.requestAnimationFrame = (f) => {
  let ran = false;
  const go = async (t) => { if (ran) return; ran = true; h.inside = true; drawn = false; try { await f(t); if (shoot && canvas) take(); } finally { h.inside = false; h.frames++; } };
  if (performance.now() - born < 180000) setTimeout(() => { if (!ran) { h.forced++; go(performance.now()); } }, 1000); // while it loads: a frame the browser never calls is called all the same
  return raf(go);
};
if (self.GPUQueue) {
  const q = GPUQueue.prototype, finished = q.onSubmittedWorkDone, submit = q.submit;
  q.submit = function (...a) { submit.apply(this, a); if (shoot && canvas && drawn) copyIt(); };
  q.onSubmittedWorkDone = function () {
    h.sent++;
    return new Promise((yes, no) => {
      const late = setTimeout(() => { h.forced++; yes(); }, 3000); // no answer in 3 s: carry on without it
      finished.call(this).then(() => { h.done++; clearTimeout(late); yes(); }, (e) => { clearTimeout(late); no(e); });
    });
  };
}
if (self.GPUAdapter) {
  const a = GPUAdapter.prototype, ask = a.requestDevice;
  a.requestDevice = async function (d) {
    const v = await ask.call(this, d);
    v.lost.then((i) => { if (i.reason !== "destroyed") { h.lost = (i.message || i.reason || "unknown").slice(0, 120); tell(); } });
    v.addEventListener("uncapturederror", (e) => { h.error ||= e.error.message.slice(0, 160); });
    return v;
  };
}
setInterval(tell, 1000);
