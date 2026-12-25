// the game's main worker, started through this file: it keeps a load going when the browser forgets to answer, and tells the page once a second how far it is.
// Seen on a phone: the engine lets three frames wait for "the graphics have finished"; when that answer never came, the page went black without a word
const h = { type: "moo_health", frames: 0, inside: false, sent: 0, done: 0, forced: 0, error: "", lost: "" };
const born = performance.now(), tell = () => self.postMessage({ ...h });
const raf = self.requestAnimationFrame?.bind(self);
if (raf) self.requestAnimationFrame = (f) => {
  let ran = false;
  const go = async (t) => { if (ran) return; ran = true; h.inside = true; try { await f(t); } finally { h.inside = false; h.frames++; } };
  if (performance.now() - born < 180000) setTimeout(() => { if (!ran) { h.forced++; go(performance.now()); } }, 1000); // while it loads: a frame the browser never calls is called all the same
  return raf(go);
};
if (self.GPUQueue) {
  const q = GPUQueue.prototype, finished = q.onSubmittedWorkDone;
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
