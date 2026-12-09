// "Payment/Transfer" in the category picker hands the row over to the payee
// field. It asks for the list of accounts straight away instead of the usual
// payees, like YNAB does.

/** How long the request stays good, in ms: it is used the moment the field opens. */
const REQUEST_LIFETIME = 1500;

let pending: { transactionId: string; at: number } | null = null;

/** The category picker chose "Payment/Transfer" for this transaction. */
export function askForTransfers(transactionId: string) {
  pending = { transactionId, at: Date.now() };
}

/**
 * True for the transaction asked about while the request is fresh. (It isn't
 * cleared on use: React may build the field twice in development.)
 */
export function takeTransferRequest(transactionId: string): boolean {
  return (
    pending != null &&
    pending.transactionId === transactionId &&
    Date.now() - pending.at < REQUEST_LIFETIME
  );
}
