// GitHub Pages cannot send the two headers that shared memory needs, so this worker adds them to every same-origin response
// Pages also lets a browser keep a file for ten minutes without asking, so a refresh could bring an old game or a mix of two: every file is asked for again, and one that has not changed costs a short answer
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));
self.addEventListener("fetch", (e) => {
  const r = e.request;
  if (new URL(r.url).origin !== self.location.origin) return;
  if (r.cache === "only-if-cached" && r.mode !== "same-origin") return;
  e.respondWith(fetch(r, r.cache === "default" || r.cache === "reload" ? { cache: "no-cache" } : {}).then((res) => {
    if (res.status === 0) return res;
    const h = new Headers(res.headers);
    h.set("Cross-Origin-Opener-Policy", "same-origin");
    h.set("Cross-Origin-Embedder-Policy", "require-corp");
    h.set("Cross-Origin-Resource-Policy", "same-origin");
    h.set("Cache-Control", "no-cache"); // the page's own memory keeps a script across a reload too
    const empty = res.status === 204 || res.status === 304 || r.method === "HEAD";
    return new Response(empty ? null : res.body, { status: res.status, statusText: res.statusText, headers: h });
  }));
});
