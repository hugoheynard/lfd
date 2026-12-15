import { InvalidReversalReasonError } from "./purchasing-shared-errors.js";

const REASON_MAX_LENGTH = 300;

/**
 * Pourquoi un frais tardif ou une facture validée se contre-passe : toujours dit.
 *
 * @throws {InvalidReversalReasonError}
 */
export function reversalReason(value: string): string {
  const reason = value.trim();
  if (reason.length === 0 || reason.length > REASON_MAX_LENGTH) {
    throw new InvalidReversalReasonError(REASON_MAX_LENGTH);
  }
  return reason;
}
