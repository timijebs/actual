/**
 * GuapWise: says when the app is there to use. A first visit waits for this
 * before it saves the whole app for offline use: on a slow connection, those
 * files would hold up the ones the app needs to open.
 */
let open: () => void;
const opened = new Promise<void>(resolve => {
  open = resolve;
});

export function appHasOpened() {
  open();
}

export function waitUntilAppOpened() {
  return opened;
}
