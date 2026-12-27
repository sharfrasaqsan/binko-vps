// Minimal PWA Service Worker for installability.
// Intentionally does NOT cache private data, Firestore/Auth traffic,
// API responses, HTML pages, or connection links.

self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(keys.map((key) => caches.delete(key)));
      await self.clients.claim();
    })()
  );
});

self.addEventListener("fetch", () => {
  // Network-only passthrough: never cache private data or connection links.
});
