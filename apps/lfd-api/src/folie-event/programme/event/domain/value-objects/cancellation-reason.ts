import { InvalidCancellationReasonError } from "../errors/event-errors.js";

const MAX_REASON_LENGTH = 500;

/** Le motif d'une annulation, sans blanc autour : jamais vide. */
export function cancellationReason(value: string): string {
  const reason = value.trim();
  if (reason.length === 0 || reason.length > MAX_REASON_LENGTH) {
    throw new InvalidCancellationReasonError(MAX_REASON_LENGTH);
  }
  return reason;
}
