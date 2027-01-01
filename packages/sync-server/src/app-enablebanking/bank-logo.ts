// GuapWise: a linked account shows its bank's own logo. The app itself may
// only load pictures from its own address, so this server fetches the logo
// once and hands it over as text the budget can keep.
import { fetch } from 'undici';

import { enableBankingService } from './services/enablebanking-service';

const TIMEOUT_MS = 10 * 1000;
const MAX_BYTES = 40 * 1024;
/** Enable Banking makes it this small for us: twice the size on screen. */
const RESIZE = '-/resize/96x/';
const IMAGE_TYPES = [
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
  'image/svg+xml',
];

/** Only Enable Banking's own pictures, never another address. */
function logoUrl(value: unknown): string | null {
  if (typeof value !== 'string' || !URL.canParse(value)) return null;
  const url = new URL(value);
  const isTheirs =
    url.hostname === 'enablebanking.com' ||
    url.hostname.endsWith('.enablebanking.com');
  if (url.protocol !== 'https:' || !isTheirs) return null;
  return value.endsWith('/') ? value + RESIZE : value;
}

async function readAtMost(
  body: AsyncIterable<Uint8Array>,
  limit: number,
): Promise<Buffer | null> {
  const parts: Uint8Array[] = [];
  let size = 0;
  for await (const part of body) {
    size += part.length;
    if (size > limit) return null;
    parts.push(part);
  }
  return Buffer.concat(parts);
}

/** The bank's logo as a data URL, or null when there is none to show. */
export async function getBankLogo(
  name: string,
  country: string | null,
): Promise<string | null> {
  const { aspsps: banks } = await enableBankingService.getAspsps(
    country ?? undefined,
  );
  const wanted = name.trim().toLowerCase();
  const bank = banks.find(each => each.name.trim().toLowerCase() === wanted);
  const url = logoUrl(bank?.logo);
  if (!url) return null;

  const response = await fetch(url, {
    signal: AbortSignal.timeout(TIMEOUT_MS),
    headers: { Accept: 'image/png,image/webp,image/*' },
  });
  const type = (response.headers.get('content-type') ?? '')
    .split(';')[0]
    .trim()
    .toLowerCase();
  if (!response.ok || !response.body || !IMAGE_TYPES.includes(type)) {
    await response.body?.cancel();
    return null;
  }
  const picture = await readAtMost(response.body, MAX_BYTES);
  return picture?.length
    ? `data:${type};base64,${picture.toString('base64')}`
    : null;
}
