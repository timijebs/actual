/**
 * Phones draw GuapWise a little smaller than its sizes say, so that more of
 * the month fits on the screen. One place for all of it: every size in the
 * code shrinks along, and nothing else needs to know.
 */
const PHONE_SCALE = 0.9;

/**
 * The widest phone. Wider ones keep their size: the page would get so many
 * pixels that it became the laptop's.
 */
const WIDEST_PHONE = 455;

/** What the page's viewport should say on a screen this wide. */
export function phoneViewport(
  content: string,
  screenWidth: number,
  screenHeight: number,
): string {
  if (Math.min(screenWidth, screenHeight) > WIDEST_PHONE) return content;
  return content.replace(/(-scale)=1(?=,|$)/g, `$1=${PHONE_SCALE}`);
}

const viewport = document.querySelector<HTMLMetaElement>(
  'meta[name="viewport"]',
);
if (viewport) {
  viewport.content = phoneViewport(
    viewport.content,
    window.screen.width,
    window.screen.height,
  );
}
