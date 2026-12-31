import { v4 as uuidv4, v5 as uuidv5 } from 'uuid';

const GUAPWISE_NAMESPACE = '3f1c2c5e-6d0b-4d8e-9a55-7f2f5f0f6b1a';

/**
 * An id worked out from what a row stands for (this payment at the bank, this
 * month's rent) instead of a random one.
 *
 * Every open device runs the bank sync and the automatic bills by itself. When
 * two do so before they have heard from each other, each adds the payment.
 * With random ids those are two payments once the devices sync; with the same
 * id they are one.
 */
export function sharedId(...parts: Array<string | number>): string {
  return uuidv5(JSON.stringify(parts), GUAPWISE_NAMESPACE);
}

/**
 * The shared id, or a random one when it has been used before: a row that was
 * deleted or that the user added on purpose for the same thing.
 */
export async function unusedSharedId(
  isUsed: (id: string) => boolean | Promise<boolean>,
  ...parts: Array<string | number>
): Promise<string> {
  const id = sharedId(...parts);
  return (await isUsed(id)) ? uuidv4() : id;
}
