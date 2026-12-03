import { BusinessError } from "../../../../platform/shared/errors/app-error.js";
import type { InvoiceIssuanceBlocker } from "../services/invoice-issuance-blockers.js";

/**
 * La facture ne peut pas partir : il manque ce que `invoiceIssuanceBlockers`
 * nomme. Rien n'est comblé ; le message cite chaque manque et son geste.
 */
export class InvoiceIssuanceBlockedError extends BusinessError {
  constructor(readonly blockers: readonly InvoiceIssuanceBlocker[]) {
    super(
      "accounting.invoice.issuance_blocked",
      `La facture ne peut pas être émise : ${blockers.map((b) => b.message).join(" ")}`,
    );
  }
}
