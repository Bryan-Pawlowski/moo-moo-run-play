// web_page: what a page round a game built with this engine has to do, with no look and no words of the game in it: the loading bar's guess, the messages when it cannot start or stops, a way back when a load freezes, one thread
// where there is no shared memory, full screen on every phone, fingers and keys that a gesture took away, sound that comes back, photos, the card for a newer version and the one for Windows handhelds.
// The game's own page has the look and calls startPage(o). It finds its parts by id and does without the ones marked *:
//   canvas  note (the loading picture; .gone when it lifts, .halt when it has bad news)  msg  sub  hint
//   photo* (img, photo-share, photo-save, photo-back)  new* (span, two buttons)  hand* (h2, p, p, button; .aside once the game shows)
// o: loading "Loading My Game"   file "my-game", a photo's name   store "mygame_", before each thing kept in the browser: games on one address share its memory   words [WORDS, the game's own], the later one wins
//    version, firstMb from scripts/publish/site.py   progress(0..1)   photo 3840, px on the long side
const el = (id) => document.getElementById(id);
export function startPage(o) {
const { words } = o, KEY = o.store, canvas = el("canvas"), note = el("note"), msg = el("msg"), sub = el("sub"), hint = el("hint");
// the device's languages in its own order; ?lang=es wins. The first one we have is used, US English when there is none
const LANGS = (new URLSearchParams(location.search).get("lang") ?? (navigator.languages?.length ? navigator.languages.join(",") : navigator.language ?? "")).slice(0, 200);
const lang = LANGS.split(",").map((l) => l.trim().toLowerCase().split(/[-_]/)[0]).find((l) => l === "en" || words.some((w) => Object.hasOwn(w, l))) ?? "en";
const tr = (s) => words.reduceRight((t, w) => t ?? w[lang]?.[s], undefined) ?? s;
document.documentElement.lang = lang;
// an iPhone or iPad with its silent switch on keeps a page's sound to itself, unless the page says that sound is what it is for
try { if (navigator.audioSession) navigator.audioSession.type = "playback"; } catch {}
msg.textContent = tr(o.loading); hint.textContent = tr(hint.textContent);
// the engine draws its own rotate prompt in English
if (lang !== "en") new MutationObserver((list) => { for (const m of list) for (const n of m.addedNodes) if (n.getAttribute?.("role") === "alert") for (const d of n.children) if (d.textContent) d.textContent = tr(d.textContent); }).observe(document.body, { childList: true });
let over = false;
// how far the bar is: the last load's time is the best guess for this one; past it the bar only creeps
const past = (() => { try { return Number(localStorage.getItem(KEY + "load_s")) || 15; } catch { return 15; } })();
const bar = (p) => o.progress?.(p);
const guess = (s) => s < past ? 0.9 * Math.sin((s / past) * 1.35) / Math.sin(1.35) : 0.9 + 0.08 * (1 - Math.exp((past - s) / past));
const say = (m, s = "") => { note.style.display = "flex"; note.classList.remove("gone"); note.classList.add("halt"); msg.textContent = tr(m); sub.textContent = tr(s); };
const fail = (m, why) => { if (over) return; over = true; console.error("[page]", m, why); say(m, why ? tr("Details: ") + why : ""); };
const APPLE = /iPhone|iPod|iPad/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1); // every browser on these is Safari underneath
const STUCK = APPLE ? "The picture stopped while the game was loading. Close other tabs and reload the page. If it happens again, open this link in Safari." : "The picture stopped while the game was loading. Close other tabs and reload the page. If it happens again, open this link in Chrome or Edge.";
// how the game's worker is doing (page_watch.js), and who we are: what a photo of the message has to say for us to find the cause
const health = { frames: 0, moved: Date.now() };
// the same game built with one thread (the solo folder): for a browser that shares no memory between threads (DuckDuckGo on Android), for the iPhone browsers that froze with two, and after any load that froze. ?solo asks for it
const kept = (k, v) => { try { if (v !== undefined) sessionStorage.setItem(k, v); return sessionStorage.getItem(k); } catch { return null; } };
let solo = new URLSearchParams(location.search).has("solo") || kept(KEY + "solo") === "1" || (APPLE && /DuckDuckGo|Ddg\/|OPT\/|OPiOS|OPR\//.test(navigator.userAgent));
const state = () => `${solo ? "solo, " : ""}${health.frames} frames${health.inside ? " + half" : ""}, graphics ${health.done ?? 0}/${health.sent ?? 0}, pushed ${health.forced ?? 0}, read back ${health.read ?? 0}${health.lost ? ", lost: " + health.lost : ""}${health.error ? ", " + health.error : ""}${health.sound ? ", no sound: " + health.sound : ""}${health.late ? ", sound late " + health.late : ""}. ` + (navigator.userAgent.match(/(?:iPhone )?OS \d+_\d+|Android \d+|(?:Ddg|DuckDuckGo|OPR|OPT|CriOS|FxiOS|EdgiOS|EdgA|SamsungBrowser|Chrome|Version)\/[\d.]+/g) ?? []).join(" ");
// the browser's graphics died under the game (a tablet short of memory): start again by itself, lighter (--light, the game's to read). Twice within two minutes: say so instead
const revive = () => {
  if (over || Date.now() - (Number(kept(KEY + "revived")) || 0) < 120000 || kept(KEY + "revived", String(Date.now())) === null) return false;
  kept(KEY + "light", "1"); over = true; console.warn("[page] graphics lost, starting again:", state());
  say("The picture stopped. Starting again…");
  const go = () => { if (!document.hidden) location.reload(); };
  document.addEventListener("visibilitychange", go); setTimeout(go, 1200);
  return true;
};
let engine = null, sized = null; // the game's worker, and the last size the page told it
window.Worker = class extends window.Worker {
  constructor(u, o) { const main = String(u).endsWith("/main_worker.js"); super(main ? new URL("page_worker.js", String(u)) : u, o); if (main) { engine = this; this.addEventListener("message", (e) => { if (e.data?.type === "page_photo") showPhoto(e.data); }); } }
  postMessage(m, ...rest) { if (m?.type === "resize") sized = m; super.postMessage(m, ...rest); }
};
// a size told while the game loads is lost: the engine takes the canvas's first size once more when its graphics start. Full screen on the loading picture then came out stretched, every touch beside its button. So it is told again when the first frames have run, and looked at again after every full screen
let settled = false;
const tellSize = (again) => {
  const c = canvas; if (!engine || !sized || !c.clientWidth || (!again && sized.width === c.clientWidth && sized.height === c.clientHeight)) return;
  console.log(`[page] size told again: ${c.clientWidth}x${c.clientHeight}`);
  engine.postMessage({ ...sized, width: c.clientWidth, height: c.clientHeight });
};
for (const n of ["fullscreenchange", "orientationchange"]) (n[0] === "f" ? document : window).addEventListener(n, () => { for (const ms of [300, 1000, 2500]) setTimeout(tellSize, ms, false); });
// the one-threaded build shares no memory with the sound thread: the game says where its mix is, its worker posts it, and page_sound.js plays it
const startSound = async (d) => {
  try {
    const s = new AudioContext({ latencyHint: "interactive", sampleRate: d.rate }), c = new MessageChannel(); // the class below also wakes it at a touch
    document.addEventListener("visibilitychange", () => { if (document.hidden) s.suspend().catch(() => {}); });
    await s.audioWorklet.addModule(new URL("./page_sound.js", location.href));
    const n = new AudioWorkletNode(s, "page-sound", { numberOfInputs: 0, outputChannelCount: [2] });
    n.port.postMessage({ port: c.port2 }, [c.port2]); n.connect(s.destination);
    engine.postMessage({ type: "page_sound", ring: d.ring, state: d.state, capacity: d.capacity, port: c.port1 }, [c.port1]);
    if (navigator.userActivation?.hasBeenActive) s.resume().catch(() => {});
    console.log("[page] sound for one thread, " + d.rate + " Hz");
  } catch (e) { health.sound = String(e?.message || e).slice(0, 90); console.error("[page] no sound:", health.sound); }
};
// photo mode: the game asks for a full-size frame, then for the frame itself, and the picture comes back from its worker
const PHOTO_LONG = o.photo ?? 3840; // px, the long side on a computer; a phone draws at its own screen's size
const shootStep = (step) => {
  if (!engine) return;
  const c = canvas, now = sized ?? { type: "resize", width: c.clientWidth, height: c.clientHeight, dpr: devicePixelRatio || 1 };
  if (step === 2) engine.postMessage({ type: "page_shoot" });
  else if (!touch) { const real = devicePixelRatio || 1, was = sized; engine.postMessage({ ...now, dpr: step === 1 ? Math.max(real, PHOTO_LONG / Math.max(now.width, now.height, 1)) : real }); sized = was; }
};
let photo = null;
const showPhoto = ({ blob, error }) => {
  if (!el("photo")) return;
  if (!blob) { console.log("[page] no photo:", error); hint.textContent = tr("This browser did not hand over the photo.") + " (" + String(error).slice(0, 90) + ")"; hint.style.display = "block"; setTimeout(() => { hint.style.display = "none"; }, 7000); return; }
  const box = el("photo"), img = box.querySelector("img"), name = o.file + "-" + new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 19).replace(/[T:]/g, "-") + ".png";
  if (photo) URL.revokeObjectURL(photo.url);
  photo = { url: URL.createObjectURL(blob), file: new File([blob], name, { type: "image/png" }), name };
  img.src = photo.url;
  let can = false; try { can = !!navigator.canShare?.({ files: [photo.file] }); } catch {}
  el("photo-share").hidden = !can;
  box.style.display = "flex";
};
if (el("photo")) {
el("photo-share").onclick = () => { navigator.share({ files: [photo.file] }).catch((e) => { if (e.name !== "AbortError") el("photo-share").hidden = true; }); };
el("photo-save").onclick = () => { const a = document.createElement("a"); a.href = photo.url; a.download = photo.name; document.body.append(a); a.click(); a.remove(); };
el("photo-back").onclick = () => { el("photo").style.display = "none"; canvas.focus?.(); };
for (const id of ["photo-share", "photo-save", "photo-back"]) { const e = el(id); e.textContent = tr(e.textContent); }
}
// phones and tablets: the first tap goes full screen, and the game's own menu has the button after that; an iPhone has no such call, only the home screen icon. Held upright, the engine's rotate prompt covers the menu, so any tap there counts
const touch = matchMedia("(pointer: coarse)").matches;
const installed = navigator.standalone === true || matchMedia("(display-mode: standalone)").matches || (matchMedia("(display-mode: fullscreen)").matches && innerWidth * innerHeight > screen.width * screen.height * 0.9); // "fullscreen" alone can be left over from before a refresh
const canFull = !!document.fullscreenEnabled && !!document.documentElement.requestFullscreen;
// one way into full screen, for the first tap and for the game's button: DuckDuckGo on Android leaves again when it is asked twice, and a first tap on that button is both
let asking = 0, byTap = 0, quiet = 0, armed = false, tries = 0, left = 0;
let leftover = false; // the page before this refresh was full screen: only then may a "yes" that changes nothing be a leftover
try { leftover = sessionStorage.getItem(KEY + "full") === "1"; sessionStorage.removeItem(KEY + "full"); } catch {}
const plainFull = Element.prototype.requestFullscreen, plainExit = document.exitFullscreen;
// Chromium answers "not granted" to a page whose view has no focus, and DuckDuckGo on Android gives the focus away each time full screen ends: it worked once and never again. A page that is handed the right to go full screen is let through all the same, and gets its focus back; a page may hand it to itself, with a touch
let lend = /Ddg\/|DuckDuckGo|; wv\)/.test(navigator.userAgent), lent = false, had = true;
const askFull = (root) => new Promise((yes, no) => {
  const go = () => { try { Promise.resolve(plainFull.call(root, { navigationUI: "hide" })).then(yes, no); } catch (e) { no(e); } };
  lent = false; had = document.hasFocus();
  if (!APPLE && (lend || !had)) try {
    const c = "page_full " + Date.now(), on = (e) => { if (e.source !== window || e.data !== c) return; removeEventListener("message", on); go(); };
    addEventListener("message", on);
    try { window.postMessage(c, { targetOrigin: location.origin, delegate: "fullscreen" }); lent = true; return; } catch { removeEventListener("message", on); }
  } catch {}
  go();
});
const noFull = (why) => { if (APPLE || document.fullscreenElement || Date.now() < quiet) return; console.log("[page] no full screen:", why); hint.textContent = tr("This browser did not go full screen. Open the game in Chrome or Samsung Internet for that.") + " (" + why + ")"; hint.style.display = "block"; clearTimeout(noFull.t); noFull.t = setTimeout(() => { hint.style.display = "none"; }, 9000); };
// after a refresh DuckDuckGo on Android still holds the old page's full screen: it turns the first request down, or says yes and does nothing, and lets go of the old one as it does. So the next tap asks again
const again = (why) => {
  asking = 0;
  if (document.fullscreenElement) try { Promise.resolve(plainExit.call(document)).catch(() => {}); } catch {}
  if (++tries > 2) { quiet = 0; setTimeout(() => noFull(why), 400); return; }
  armed = true;
  console.log("[page] full screen, once more:", why);
  hint.textContent = tr("Tap once more for full screen."); hint.style.display = "block"; clearTimeout(noFull.t); noFull.t = setTimeout(() => { hint.style.display = "none"; }, 6000);
};
const goFull = () => {
  if (document.fullscreenElement || Date.now() - asking < 2500) return Promise.resolve();
  asking = Date.now(); armed = false;
  const was = innerWidth * innerHeight, mine = asking;
  const root = document.documentElement, late = setTimeout(() => { asking = 0; noFull("no answer"); }, 2500);
  if (!plainFull) { clearTimeout(late); asking = 0; noFull("not offered"); return Promise.resolve(); }
  return askFull(root).then(() => {
    clearTimeout(late); hint.style.display = "none";
    setTimeout(() => { // did it really happen?
      if (left > mine || APPLE) return;
      const now = innerWidth * innerHeight;
      if (document.fullscreenElement && (!leftover || now > was * 1.03 || now > screen.width * screen.height * 0.9)) { tries = 0; leftover = false; } else again(document.fullscreenElement ? "no change" : "turned down");
    }, 1300);
  }, (e) => {
    clearTimeout(late); asking = 0; const why = String(e?.message || e).slice(0, 90);
    if (/not granted/i.test(why) && !lent) { lend = true; again(why); } else noFull(why + (lent ? ", handed over" : "") + (had ? "" : ", no focus"));
  });
};
canvas.requestFullscreen = () => { quiet = 0; return goFull(); }; // the game's button: a refusal is told
addEventListener("beforeunload", () => { if (document.fullscreenElement) try { sessionStorage.setItem(KEY + "full", "1"); plainExit.call(document).catch(() => {}); } catch {} }); // a refresh: leave properly, so the browser lets go
if (plainExit) document.exitFullscreen = () => { if (Date.now() - byTap < 1500) return Promise.resolve(); left = Date.now(); return plainExit.call(document); }; // the tap that brought us in was on the button, which by then says "exit"
if (touch && canFull && !installed) {
  let asked = false;
  const enter = () => { asked = true; byTap = Date.now(); quiet = byTap + 2700; goFull(); }; // nobody asked in words: a refusal says nothing
  addEventListener("pointerup", (e) => { if ((!asked || armed || innerHeight > innerWidth) && e.pointerType === "touch" && !document.fullscreenElement) enter(); }, true);
}
const iphone = /iPhone|iPod/.test(navigator.userAgent) && !canFull && !installed;
if (iphone) hint.style.display = "block";
// a system gesture, another app or a lost window takes the fingers and keys away without an "up", and the engine listens for touchend and keyup alone: keep our own list of what is down and lift whatever is gone
const fingers = new Map(), gone = new Map(), keys = new Set(), clicks = new Set();
const send = (type, t) => { const e = new Event(type, { cancelable: true }); Object.defineProperty(e, "changedTouches", { value: [t] }); e.ours = true; canvas.dispatchEvent(e); };
const lift = (id, tell) => {
  const t = fingers.get(id);
  if (!t) return;
  fingers.delete(id);
  gone.delete(id); gone.set(id, t);
  if (gone.size > 4) gone.delete(gone.keys().next().value);
  if (tell) send("touchend", t);
  for (const ms of [150, 600, 2000, 5000]) setTimeout(() => { if (!fingers.has(id)) send("touchend", t); }, ms); // said again: the engine keeps 20 events while a frame is busy and drops the rest, and full screen can stall it for seconds
};
const at = (t) => ({ identifier: t.identifier, clientX: t.clientX, clientY: t.clientY });
const onTouch = (e) => {
  if (e.ours) return;
  const down = new Set([...e.touches, ...e.changedTouches].map((t) => t.identifier));
  for (const id of [...fingers.keys()]) if (!down.has(id)) lift(id, true);
  // a finger whose end was lost would turn every later drag into a pinch: before a new touch, say once more who is gone
  if (e.type === "touchstart") for (const [id, t] of gone) if (!down.has(id)) send("touchend", t);
  for (const t of e.changedTouches) {
    if (e.type === "touchend") lift(t.identifier, false);
    else if (e.type === "touchcancel") lift(t.identifier, true);
    else {
      if (e.type === "touchmove" && !fingers.has(t.identifier)) send("touchstart", at(t)); // a finger that stayed down through the break takes hold again
      fingers.set(t.identifier, at(t));
    }
  }
};
for (const n of ["touchstart", "touchmove", "touchend", "touchcancel"]) canvas.addEventListener(n, onTouch, { capture: true, passive: true });
addEventListener("keydown", (e) => { keys.add(e.code); }, true);
addEventListener("keyup", (e) => { keys.delete(e.code); }, true);
canvas.addEventListener("mousedown", (e) => { clicks.add(e.button); }, true);
canvas.addEventListener("mouseup", (e) => { clicks.delete(e.button); }, true);
const letGo = () => {
  for (const id of [...fingers.keys()]) lift(id, true);
  for (const code of [...keys]) dispatchEvent(new KeyboardEvent("keyup", { code }));
  for (const button of [...clicks]) canvas.dispatchEvent(new MouseEvent("mouseup", { button }));
};
addEventListener("blur", letGo);
addEventListener("pagehide", letGo);
for (const n of ["fullscreenchange", "webkitfullscreenchange"]) document.addEventListener(n, letGo); // the page moves to another window: iPadOS can take the fingers without a word
document.addEventListener("visibilitychange", () => { if (document.hidden) letGo(); });
// in full screen the browser keeps Escape to leave it, and the game's pause menu never hears it: Chrome and Edge hand the key over when asked (holding it still leaves); elsewhere the game pauses when full screen ends
document.addEventListener("fullscreenchange", () => { if (document.fullscreenElement) navigator.keyboard?.lock?.(["Escape"]).catch(() => {}); else navigator.keyboard?.unlock?.(); });
// a call, another app or a locked screen stops the sound on iOS ("interrupted"), and the engine wakes only what it stopped itself: wake whatever has played once and stands still, now, a little later, and at the next tap
const sounds = new Set();
const kick = async (s) => { await Promise.race([s.suspend().catch(() => {}), new Promise((k) => setTimeout(k, 300))]); if (!document.hidden) s.resume().catch(() => {}); };
const wake = (tapped) => {
  if (document.hidden) return;
  for (const s of sounds) {
    const t = s.currentTime;
    if (s.state === "closed") sounds.delete(s);
    else if (s.state !== "running") { if (tapped || t > 0) s.resume().catch(() => {}); }
    else setTimeout(() => { if (!document.hidden && s.state === "running" && s.currentTime === t) kick(s); }, 400); // says it runs, but its clock stands still
  }
};
const wakeSoon = () => { for (const ms of [0, 300, 1000, 3000]) setTimeout(wake, ms, false); };
if (window.AudioContext) window.AudioContext = class extends window.AudioContext {
  constructor(...a) { super(...a); sounds.add(this); this.addEventListener("statechange", () => { if (this.state !== "running" && this.currentTime > 0) wakeSoon(); }); }
};
document.addEventListener("visibilitychange", wakeSoon);
document.addEventListener("resume", wakeSoon);
for (const n of ["pageshow", "focus"]) addEventListener(n, wakeSoon);
for (const n of ["touchend", "pointerup", "keydown"]) addEventListener(n, () => wake(true), { capture: true, passive: true });
async function isolated() {
  if (window.crossOriginIsolated) { sessionStorage.removeItem(KEY + "iso"); return true; }
  if (!window.isSecureContext || !("serviceWorker" in navigator)) throw new Error("service workers are not available");
  await navigator.serviceWorker.register("./sw.js");
  await Promise.race([navigator.serviceWorker.ready, new Promise((_, no) => setTimeout(() => no(new Error("the service worker did not start")), 15000))]);
  const n = Number(sessionStorage.getItem(KEY + "iso") || 0);
  if (n >= 2) throw new Error("the page could not be isolated");
  sessionStorage.setItem(KEY + "iso", String(n + 1));
  location.reload();
  return new Promise(() => {});
}
// the engine is ready on its first frame, but the screen stays dark until the world is in. The game says when its dark cover is off (PageShown);
// the brightness alone is only the way out if it never says so, and has to last: one bright frame may still have the cover to come
// false: no frame has come for 40 s (25 with threads: there is another build to try) with the page in view, or there is nothing to see after four minutes
async function picture(told) {
  const c = document.createElement("canvas"); c.width = c.height = 16;
  const g = c.getContext("2d", { willReadFrequently: true });
  let since = 0, heard = 0;
  health.moved = Date.now();
  for (const end = Date.now() + 240000; Date.now() < end && !over; ) {
    await new Promise((r) => setTimeout(r, 60));
    if (document.hidden) health.moved = Date.now();
    if (Date.now() - health.moved > (solo ? 40000 : 25000)) return false;
    if (told.at && !heard) heard = Date.now();
    try {
      g.clearRect(0, 0, 16, 16);
      g.drawImage(canvas, 0, 0, 16, 16);
      const d = g.getImageData(0, 0, 16, 16).data;
      let lit = 0;
      for (let i = 0; i < d.length; i += 4) if (d[i] + d[i + 1] + d[i + 2] > 60) lit++;
      if (lit <= 40) since = 0;
      else if (heard || Date.now() - (since ||= Date.now()) > 15000) return true;
    } catch { if (heard) return true; } // a browser that won't show us the picture: the game's word is enough
    if (heard && Date.now() - heard > 4000) return true; // a very dark place
  }
  return over;
}
// a newer version on the site: the page asks for version.json now and then and offers a refresh; sw.js sees to it that a reload brings the new files
const VERSION = o.version ?? "";
function watch() {
  if (!VERSION || !el("new")) return;
  const card = el("new"), words = card.querySelector("span"), [yes, no] = card.querySelectorAll("button");
  let asked = Date.now(), put = "";
  const check = async () => {
    if (document.hidden || over || card.style.display === "flex" || Date.now() - asked < 60000) return;
    asked = Date.now();
    try {
      const r = await fetch("version.json", { cache: "no-store" });
      if (!r.ok) return;
      const { v } = await r.json();
      if (!v || v === VERSION || v === put) return;
      put = v; // "Later" is an answer: not asked again for this one
      words.textContent = tr("A new version of the game is ready"); yes.textContent = tr("Refresh"); no.textContent = tr("Later");
      card.style.display = "flex";
    } catch { /* offline: the next look will do */ }
  };
  yes.onclick = () => location.reload();
  no.onclick = () => { card.style.display = "none"; };
  for (const b of [yes, no]) b.addEventListener("mousedown", (e) => e.preventDefault()); // the keys stay with the game
  setInterval(() => { if (Date.now() - asked >= 300000) check(); }, 30000);
  document.addEventListener("visibilitychange", check);
}
// a Windows handheld (ROG Ally and its kind) starts with its pads posing as a mouse and keys, and only its own settings change that: said while the game loads, until it is closed.
// No page is told "this is a handheld": it is Windows with touch on a small screen and none of the graphics no handheld has, so a small touch laptop may see it once too. ?handheld shows it anywhere
async function handheld() {
  if (!el("hand")) return;
  const asked = new URLSearchParams(location.search).has("handheld"), sides = [screen.width, screen.height].sort((a, b) => a - b);
  const pad = () => [...(navigator.getGamepads?.() ?? [])].some((p) => p?.connected);
  try { if (!asked && localStorage.getItem(KEY + "handheld")) return; } catch {}
  if (!asked && (!/Windows NT/.test(navigator.userAgent) || !navigator.maxTouchPoints || sides[0] > 820 || sides[1] > 1400 || pad())) return;
  const laptop = asked ? false : navigator.gpu.requestAdapter().then((a) => a?.info?.vendor === "nvidia" || /^gen-/.test(a?.info?.architecture ?? ""), () => false);
  if (await Promise.race([laptop, new Promise((k) => setTimeout(k, 1000))])) return; // busy loading, the answer can take seconds: then it is taken back below
  const card = el("hand"), [how, auto] = card.querySelectorAll("p"), ok = card.querySelector("button"), ua = navigator.userAgent;
  const app = /DuckDuckGo|Ddg\//.test(ua) ? "" : /Edg\//.test(ua) ? "msedge.exe" : /OPR\//.test(ua) ? "opera.exe" : /Firefox\//.test(ua) ? "firefox.exe" : /Chrome\//.test(ua) ? "chrome.exe" : "";
  card.querySelector("h2").textContent = tr("Playing on a handheld?"); how.textContent = tr("For the sticks and buttons, set Control Mode to Gamepad.");
  auto.textContent = tr("ROG Ally: to have it switch by itself, open Armoury Crate SE, then Manage Library and Add Game/App. Add this browser{app} and leave Control Mode on Auto.").replace("{app}", app && ` (${app})`);
  ok.textContent = tr("Got it");
  card.style.display = "flex";
  const room = () => { note.style.paddingBottom = card.style.display === "flex" ? card.offsetHeight + 14 + "px" : ""; }; // the picture and the bar move up for it
  room(); addEventListener("resize", room); document.fonts?.ready.then(room);
  const look = new MutationObserver(() => { card.classList.toggle("aside", note.classList.contains("gone")); if (over) shut(); }); // the title's menu is on the left
  let held = "";
  const shut = (read) => {
    if (card.style.display !== "flex") return;
    card.style.display = "none"; room(); look.disconnect(); removeEventListener("resize", room); removeEventListener("gamepadconnected", works);
    if (read) try { localStorage.setItem(KEY + "handheld", "1"); } catch {}
  };
  const works = () => shut();
  Promise.resolve(laptop).then((is) => { if (is) shut(); });
  look.observe(note, { attributes: true, attributeFilter: ["class"] });
  addEventListener("gamepadconnected", works); // it is in Gamepad mode after all
  ok.onclick = () => shut(true);
  ok.addEventListener("mousedown", (e) => e.preventDefault()); // the keys stay with the game
  // its A is Enter and its B Escape: they close the card, and that press goes no further, or it would start a new game behind it
  addEventListener("keydown", (e) => { if (e.code !== "Enter" && e.code !== "Escape") return; if (card.style.display === "flex") { held = e.code; shut(true); } if (held === e.code) { e.stopPropagation(); e.preventDefault(); } }, true);
  addEventListener("keyup", (e) => { if (held === e.code) held = ""; }, true);
}
// ?info on the address: how fast the game draws and how its browser behaves, on screen while it plays, for a picture from somebody else's phone
function report() {
  let sent = health.sent ?? 0, at = Date.now();
  setInterval(() => {
    const now = Date.now(), n = health.sent ?? 0; hint.textContent = `${((n - sent) * 1000 / (now - at)).toFixed(0)} pictures a second, ${canvas.width}x${canvas.height}, sound ${[...sounds].map((s) => s.state).join(" ") || "not started"}. ${state()}`;
    hint.style.display = "block"; sent = n; at = now;
  }, 2000);
}
async function start() {
  if (!solo) try { await isolated(); } catch (e) { solo = true; console.log("[page] one thread:", e.message); }
  if (!navigator.gpu && APPLE) { fail("The game needs iOS 26 or newer. Update this device in Settings, then open the link again.", "navigator.gpu is missing. " + state()); return; }
  if (!navigator.gpu) { fail("This browser has no WebGPU, which the game needs. Use an up-to-date Chrome or Edge.", "navigator.gpu is missing"); return; }
  handheld();
  const t0 = Date.now();
  let playing = false, shown = 0; // shown: when the player last came back to the page
  document.addEventListener("visibilitychange", () => { if (!document.hidden) shown = Date.now(); });
  const move = setInterval(() => { if (over) clearInterval(move); else bar(guess((Date.now() - t0) / 1000)); }, 60);
  const tick = setInterval(() => {
    const s = Math.round((Date.now() - t0) / 1000);
    sub.textContent = s < 15 ? s + (o.firstMb ? tr(" s, about {mb} MB on the first visit").replace("{mb}", o.firstMb) : " s") : s < 60 ? s + tr(" s, still loading; a slow connection or phone takes longer") : s + tr(" s. Something may be wrong: try reloading the page");
  }, 1000);
  try {
    const [{ createGame }, { hostMessages }] = await Promise.all(solo ? [import("./solo/main.js"), import("./solo/host_messages.gen.js")] : [import("./main.js"), import("./host_messages.gen.js")]);
    const p = new URLSearchParams(location.search);
    const game = createGame({ ...(solo ? { baseUrl: new URL("./", location.href).href, wasmUrl: new URL("./solo/game.wasm", location.href).href } : {}), canvas: canvas, commands: p.get("commands") ?? "", args: ["--lang", LANGS, "--phone", APPLE ? "apple" : "other", ...(solo ? ["--sound", "page"] : []), ...(kept(KEY + "light") === "1" ? ["--light"] : [])], onEngineMessage: (m) => { if (m?.type === "page_health") { if (m.frames !== health.frames) health.moved = Date.now(); Object.assign(health, m); if (!settled && m.frames > 0) { settled = true; tellSize(true); } } } });
    game.onexit = () => { if (health.lost) { clearInterval(tick); if (revive()) return; fail(playing ? "The game stopped. Reload the page to start again." : STUCK, state()); return; } over = true; say("Thanks for playing.", "Reload the page to start again."); };
    game.oncrash = (m) => { clearInterval(tick); setTimeout(() => (health.lost && revive()) || fail("The game stopped. Reload the page to start again.", `${playing ? "play" : "load"} ${Math.round((Date.now() - t0) / 1000)} s${Date.now() - shown < 60000 ? ", back " + Math.round((Date.now() - shown) / 1000) + " s" : ""}. ` + (health.why ? health.why + " " : "") + (health.lost ? state() + " " : "") + String(m).replace(/https?:\/\/[^\s)]*?((solo\/)?game\.wasm)/g, "$1").replace(/:?wasm-function\[(\d+)\]/g, " $1").slice(0, 420)), 80); }; // when it stopped says as much as where
    const told = { at: 0 };
    const from = hostMessages(game).on;
    from.page_shown(() => { told.at = Date.now(); });
    from.page_photo?.((m) => shootStep(m.step));
    from.page_sound?.(startSound);
    await game.ready;
    if (!(await picture(told))) {
      if (!solo && kept(KEY + "solo", "1") === "1") { location.reload(); return; } // the load froze: once more, with one thread
      clearInterval(tick); clearInterval(move); fail(STUCK, state()); try { game.stop(); } catch {} return; }
    playing = true;
    watch();
    if (new URLSearchParams(location.search).has("info")) report();
    clearInterval(tick);
    clearInterval(move);
    if (!over) {
      try { localStorage.setItem(KEY + "load_s", String(Math.min(60, Math.max(2, (Date.now() - t0) / 1000)))); } catch {}
      bar(1);
      setTimeout(() => { if (!over) note.classList.add("gone"); }, 250);
      setTimeout(() => { if (!over) note.style.display = "none"; }, 1100);
    }
    setTimeout(() => { hint.style.display = "none"; }, 7000);
  } catch (e) {
    clearInterval(tick);
    if (e.code === "webgpu_unavailable") fail("The game could not use the graphics card in this browser. Turn on hardware acceleration in the browser's settings, or update it.", e.reason);
    else if (e.code === "memory_unavailable") fail("This device did not have enough free memory for the game. Close other tabs and reload.", e.reason);
    else fail("The game could not start. Reload the page to try again.", e.message ?? String(e));
  }
}
start();
}
