/**
 * The message of an error from the server. Server errors arrive as plain
 * objects with a `message`, not as `Error`, so `instanceof Error` misses them
 * and the user saw "[object Object]".
 */
export function errorText(err: unknown, fallback: string): string {
  if (typeof err === 'string' && err) {
    return err;
  }
  if (typeof err === 'object' && err !== null && 'message' in err) {
    const { message } = err;
    if (typeof message === 'string' && message) {
      return message;
    }
  }
  return fallback;
}
