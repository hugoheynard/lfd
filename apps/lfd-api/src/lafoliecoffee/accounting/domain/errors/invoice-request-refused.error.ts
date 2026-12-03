import { BusinessError } from "../../../../platform/shared/errors/app-error.js";
import type { InvoiceRequestRefusal } from "../services/invoice-request-refusals.js";

/**
 * **La demande de facture est refusée**, par codes, tous ensemble
 * (`plan-bloc-invoicing.md`, § 3.1). Levée avant de prendre un numéro.
 * L'application la traduit en `InvoiceIssuanceBlockedError`, avec les
 * phrases qui renvoient à ses écrans ; ce message-ci ne sert qu'au journal
 * technique d'un appelant qui l'aurait laissée passer.
 */
export class InvoiceRequestRefusedError extends BusinessError {
  constructor(readonly refusals: readonly InvoiceRequestRefusal[]) {
    super(
      "invoicing.request_refused",
      `La demande de facture est refusée (${refusals.map((refusal) => refusal.code).join(", ")}) : ` +
        "la fiche de l'entité ou du client est à compléter.",
    );
  }
}
