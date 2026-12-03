import { ResourceNotFoundError } from "../../../../platform/shared/errors/app-error.js";

/**
 * La pièce n'existe pas. Code et message sont ceux que l'écran lit déjà,
 * quel que soit le bloc qui refuse.
 */
export class InvoiceNotFoundError extends ResourceNotFoundError {
  constructor(readonly invoiceId: string) {
    super(
      "accounting.invoice.not_found",
      `Facture ${invoiceId} introuvable. Rouvrir la liste des factures : celle-ci n'existe pas, ou n'est pas adressée à cette société.`,
    );
  }
}
