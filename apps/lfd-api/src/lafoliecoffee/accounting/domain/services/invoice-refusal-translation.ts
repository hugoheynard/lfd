import { InvoiceIssuanceBlockedError } from "../errors/invoice-issuance-blocked.error.js";
import { InvoiceRequestRefusedError } from "../../../../invoicing/invoice/domain/errors/invoice-request-refused.error.js";
import { blockerOfRefusal } from "./invoice-issuance-blockers.js";

/**
 * **Le refus de l'émission, dit au staff** (`plan-bloc-invoicing.md`, § 3.5,
 * point 2) : une `InvoiceRequestRefusedError` par codes devient la même
 * `InvoiceIssuanceBlockedError` qu'avant, avec ses phrases et dans le même
 * ordre. Toute autre erreur passe telle quelle.
 */
export function translatedRefusal(error: unknown): unknown {
  return error instanceof InvoiceRequestRefusedError
    ? new InvoiceIssuanceBlockedError(error.refusals.map(blockerOfRefusal))
    : error;
}
