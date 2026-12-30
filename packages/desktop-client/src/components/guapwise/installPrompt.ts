/**
 * Keeps the browser's "install this app" offer. Chrome and Edge send it once,
 * early, so it is caught here as soon as the app starts and kept until a
 * screen asks for it.
 */

type InstallChoice = { outcome: 'accepted' | 'dismissed' };

type InstallEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<InstallChoice>;
};

let offer: InstallEvent | null = null;
let installed = false;
const listeners = new Set<() => void>();
let snapshot = { canPrompt: false, installed: false };

function update() {
  snapshot = { canPrompt: offer != null, installed };
  listeners.forEach(listener => listener());
}

if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', event => {
    // Keep the offer for a button of ours instead of the browser's mini bar.
    event.preventDefault();
    offer = event as InstallEvent;
    update();
  });
  window.addEventListener('appinstalled', () => {
    offer = null;
    installed = true;
    update();
  });
}

export function subscribeInstall(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getInstallSnapshot() {
  return snapshot;
}

/** Shows the browser's install box. Resolves true if the user accepted. */
export async function promptInstall(): Promise<boolean> {
  if (!offer) return false;
  const current = offer;
  // The offer works once; a new one comes if the user says no.
  offer = null;
  update();
  await current.prompt();
  const choice = await current.userChoice;
  return choice.outcome === 'accepted';
}
