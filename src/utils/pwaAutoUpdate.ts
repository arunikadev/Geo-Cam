const RELOADED_BUILD_STORAGE_KEY = 'geo-cam-reloaded-build';
const MIN_CHECK_INTERVAL_MS = 15_000;
const PERIODIC_CHECK_INTERVAL_MS = 5 * 60 * 1000;

export function shouldForceReloadForVersion(
  currentBuildId: string,
  remoteBuildId: string | null | undefined,
  lastReloadedBuildId: string | null
): boolean {
  const current = currentBuildId.trim();
  const remote = typeof remoteBuildId === 'string' ? remoteBuildId.trim() : '';
  if (!current || !remote) return false;
  if (current === remote) return false;
  if (lastReloadedBuildId && lastReloadedBuildId.trim() === remote) return false;
  return true;
}

function readLastReloadedBuild(): string | null {
  try {
    return sessionStorage.getItem(RELOADED_BUILD_STORAGE_KEY);
  } catch {
    return null;
  }
}

function writeLastReloadedBuild(buildId: string): void {
  try {
    sessionStorage.setItem(RELOADED_BUILD_STORAGE_KEY, buildId);
  } catch {
    // Ignore restricted sessionStorage environments
  }
}

export function initPwaAutoUpdate(currentBuildId: string): void {
  if (typeof window === 'undefined') return;

  let isReloading = false;
  let lastCheckAt = 0;
  let hadController = Boolean(
    'serviceWorker' in navigator && navigator.serviceWorker.controller
  );
  let registration: ServiceWorkerRegistration | null = null;

  const triggerReloadOnce = () => {
    if (isReloading) return;
    isReloading = true;
    window.location.reload();
  };

  const hardRefreshToVersion = async (remoteBuildId: string) => {
    if (isReloading) return;
    writeLastReloadedBuild(remoteBuildId);

    try {
      if ('caches' in window) {
        const keys = await caches.keys();
        await Promise.all(keys.map((key) => caches.delete(key)));
      }
    } catch {
      // Continue reload even if cache cleanup fails
    }

    try {
      if ('serviceWorker' in navigator) {
        const registrations = await navigator.serviceWorker.getRegistrations();
        await Promise.all(registrations.map((reg) => reg.unregister()));
      }
    } catch {
      // Continue reload even if unregister fails
    }

    triggerReloadOnce();
  };

  const checkForUpdate = async (force = false) => {
    if (isReloading) return;
    if (typeof navigator !== 'undefined' && !navigator.onLine) return;

    const now = Date.now();
    if (!force && now - lastCheckAt < MIN_CHECK_INTERVAL_MS) return;
    lastCheckAt = now;

    if (registration) {
      registration.update().catch(() => {});
    }

    try {
      const res = await fetch(`/version.json?t=${Date.now()}`, {
        method: 'GET',
        cache: 'no-store',
      });
      if (!res.ok) return;

      const contentType = res.headers.get('content-type') || '';
      if (!contentType.includes('application/json')) return;

      const data = (await res.json()) as { buildId?: string };
      const lastReloaded = readLastReloadedBuild();

      if (shouldForceReloadForVersion(currentBuildId, data.buildId, lastReloaded)) {
        await hardRefreshToVersion(data.buildId as string);
      }
    } catch {
      // Ignore transient offline or network errors
    }
  };

  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (hadController) {
        triggerReloadOnce();
      } else {
        hadController = true;
      }
    });

    navigator.serviceWorker.addEventListener('message', (event: MessageEvent) => {
      const payload = event.data as { type?: string } | null;
      if (payload?.type === 'GEO_CAM_FORCE_RELOAD') {
        triggerReloadOnce();
      }
    });

    const registerWorker = () => {
      navigator.serviceWorker
        .register('/sw.js', { scope: '/', updateViaCache: 'none' })
        .then((reg) => {
          registration = reg;
          void checkForUpdate(true);
        })
        .catch(() => {
          void checkForUpdate(true);
        });
    };

    if (document.readyState === 'complete') {
      registerWorker();
    } else {
      window.addEventListener('load', registerWorker, { once: true });
    }
  } else {
    void checkForUpdate(true);
  }

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      void checkForUpdate(false);
    }
  });

  window.addEventListener('focus', () => {
    void checkForUpdate(false);
  });

  window.addEventListener('online', () => {
    void checkForUpdate(true);
  });

  window.setInterval(() => {
    if (document.visibilityState === 'visible') {
      void checkForUpdate(false);
    }
  }, PERIODIC_CHECK_INTERVAL_MS);
}
