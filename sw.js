"use strict";
// 只缓存应用界面。绝不代理邀请、信令、带参数的请求和第三方网址。
const root = self.registration.scope;
const prefix = "skylight-shell:" + root + ":";
const version = prefix + "3";
const files = ["./", "direct.css", "direct.js", "assistant.css", "assistant.js",
    "app.webmanifest", "icon-192.png", "icon-1024.png"]
    .map(path => new URL(path, root).href);

self.addEventListener("install", event => {
    event.waitUntil(caches.open(version).then(cache =>
        cache.addAll(files.map(url => new Request(url, {cache:"reload", redirect:"error", credentials:"omit"})))));
});
self.addEventListener("activate", event => {
    event.waitUntil((async () => {
        for (const id of await caches.keys()) {
            if (id.startsWith(prefix) && id !== version) await caches.delete(id);
        }
        await self.clients.claim();
    })());
});
self.addEventListener("fetch", event => {
    const req = event.request;
    if (req.method !== "GET" || req.headers.has("authorization") || !files.includes(req.url)) return;
    event.respondWith((async () => {
        const hit = await (await caches.open(version)).match(req.url);
        return hit || fetch(req);
    })());
});
