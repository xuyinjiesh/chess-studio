import { useSyncExternalStore } from 'react';

type InstallEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{outcome: 'accepted' | 'dismissed'}>;
};
type Status = {
  offline: 'preparing' | 'ready' | 'update' | 'failed' | 'unsupported';
  online: boolean;
  installed: boolean;
  prompt?: InstallEvent;
};

let status: Status = {
  offline: 'preparing',
  online: navigator.onLine,
  installed: window.matchMedia('(display-mode: standalone)').matches,
};
const listeners = new Set<() => void>();
function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
export function useAppStatus() {
  return useSyncExternalStore(subscribe, () => status);
}
function change(patch: Partial<Status>) {
  status = {...status, ...patch};
  listeners.forEach(listener => listener());
}

export async function installApp() {
  const event = status.prompt;
  if (!event) return;
  change({prompt: undefined});
  try {
    await event.prompt();
    if ((await event.userChoice).outcome === 'accepted') change({installed: true});
  } catch { /* The browser menu remains available if a prompt expires. */ }
}

let registration: ServiceWorkerRegistration | undefined;
let checking = false;
let lastCheck = 0;

function trackWorker(reg: ServiceWorkerRegistration) {
  const worker = reg.installing ?? reg.waiting ?? reg.active;
  function sync() {
    if (registration !== reg) return;
    if (reg.active?.state === 'activated') {
      change({offline: reg.waiting ? 'update' : 'ready'});
    } else if (!worker || worker.state === 'redundant') {
      registration = undefined;
      change({offline: 'failed'});
    }
  }
  sync();
  worker?.addEventListener('statechange', sync);
}

export async function checkForUpdates() {
  if (checking || registration?.installing || registration?.waiting) return;
  checking = true;
  lastCheck = Date.now();
  try {
    if (!registration) {
      const scope = new URL(import.meta.env.BASE_URL, location.href).href;
      const current = await navigator.serviceWorker.getRegistration(scope);
      const existing = current?.scope === scope && current.active?.scriptURL === scope + 'sw.js';
      if (!existing) change({offline: 'preparing'});
      const reg = existing ? current : await navigator.serviceWorker.register(scope + 'sw.js', {
        scope, updateViaCache: 'none',
      });
      registration = reg;
      reg.addEventListener('updatefound', () => trackWorker(reg));
      trackWorker(reg);
      if (!existing || reg.installing || reg.waiting) return;
    }
    if (navigator.onLine) await registration.update();
  } catch {
    // An unsuccessful update leaves the active offline release fully usable.
    if (!registration?.active) change({offline: 'failed'});
  } finally {
    checking = false;
  }
}

// Start once for the whole document. The gallery may be opened long after the
// browser offered its single-use install prompt, or after an offline restart.
export function startPwa() {
  window.addEventListener('beforeinstallprompt', event => {
    event.preventDefault();
    change({prompt: event as InstallEvent});
  });
  window.addEventListener('appinstalled', () => change({installed: true, prompt: undefined}));
  if (!('serviceWorker' in navigator)) {
    change({offline: 'unsupported'});
    return;
  }
  void checkForUpdates();
  window.addEventListener('offline', () => change({online: false}));
  window.addEventListener('online', () => {
    change({online: true});
    void checkForUpdates();
  });
  function checkWhenVisible() {
    if (navigator.onLine && !document.hidden && Date.now() - lastCheck >= 10 * 60_000) void checkForUpdates();
  }
  document.addEventListener('visibilitychange', checkWhenVisible);
  window.setInterval(checkWhenVisible, 60 * 60_000);
}
