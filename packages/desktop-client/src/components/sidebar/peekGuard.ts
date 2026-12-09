// Right after the sidebar is hidden, the pointer still rests where it was,
// which is on the sliding sidebar. Without this guard that counts as hovering
// it, and the sidebar slides back open instead of collapsing into the rail.
const PEEK_BLOCK_MS = 800;

let blockedUntil = 0;

export function blockSidebarPeek(ms: number = PEEK_BLOCK_MS) {
  blockedUntil = Date.now() + ms;
}

export function isSidebarPeekBlocked() {
  return Date.now() < blockedUntil;
}
