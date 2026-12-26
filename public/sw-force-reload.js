const SW_META_CACHE = 'geo-cam-sw-meta';
const RELOAD_MARKER_URL = '/__sw-force-reload';

let isUpgradeInstall = false;

self.addEventListener('install', (event) => {
  if (self.registration && self.registration.active) {
    isUpgradeInstall = true;
    event.waitUntil(
      caches
        .open(SW_META_CACHE)
        .then((cache) => cache.put(RELOAD_MARKER_URL, new Response('1')))
        .catch(() => {})
    );
  }
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      let shouldReload = isUpgradeInstall;
      try {
        const cache = await caches.open(SW_META_CACHE);
        const marker = await cache.match(RELOAD_MARKER_URL);
        if (marker) {
          shouldReload = true;
          await cache.delete(RELOAD_MARKER_URL);
        }
      } catch {
        // Ignore Cache Storage errors in restricted modes
      }

      await self.clients.claim();

      if (!shouldReload) return;

      // Schedule outside activate's waitUntil so the SW finishes transitioning to
      // "activated" before triggering client.navigate (avoids Chromium activation deadlock).
      self.setTimeout(() => {
        self.clients
          .matchAll({
            type: 'window',
            includeUncontrolled: true,
          })
          .then((windowClients) => {
            for (const client of windowClients) {
              try {
                client.postMessage({ type: 'GEO_CAM_FORCE_RELOAD' });
              } catch {
                // Ignore postMessage failure on closing tabs
              }
              if ('navigate' in client && client.url) {
                Promise.resolve(client.navigate(client.url)).catch(() => {
                  // Fallback to postMessage on browsers restricting client.navigate
                });
              }
            }
          })
          .catch(() => {});
      }, 150);
    })()
  );
});
