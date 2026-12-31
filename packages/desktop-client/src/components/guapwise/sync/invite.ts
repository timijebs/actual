const KEY = 'guapwise-invite';

/**
 * An invitation link opens the app with its code: /?invite=... This device
 * remembers it until someone signs in, so nobody has to type it.
 */
export function rememberInviteFromAddress() {
  const url = new URL(window.location.href);
  const invite = url.searchParams.get('invite')?.trim();
  if (invite == null) return;
  url.searchParams.delete('invite');
  window.history.replaceState(window.history.state, '', url);
  if (invite) window.localStorage.setItem(KEY, invite);
}

export function savedInvite(): string {
  return window.localStorage.getItem(KEY) ?? '';
}

export function forgetInvite() {
  window.localStorage.removeItem(KEY);
}
