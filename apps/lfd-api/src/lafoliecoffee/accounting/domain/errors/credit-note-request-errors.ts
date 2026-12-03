import { BusinessError } from "../../../../platform/shared/errors/app-error.js";

/**
 * Les deux raisons pour lesquelles un avoir de remboursement ne s'émet pas
 * (`documentation/comptabilite/facturation/plan-bloc-invoicing.md`, § 3.2) :
 * des CODES, que la demande lève avant de prendre un numéro et que
 * `OrderInvoiceRequests` traduit en signal. Des valeurs écrites dans aucun
 * journal : c'est la traduction qui l'est.
 */
export type CreditNoteRefusalCode = "credit_exceeds_remaining" | "credit_not_prepaid";

/**
 * Un avoir refusé avant toute écriture. Il n'arrive jamais à l'écran : la
 * porte des demandes l'intercepte et signale le remboursement sans avoir. Le
 * message le dit pour le cas où il serait lu ailleurs.
 */
export class CreditNoteRequestRefusedError extends BusinessError {
  constructor(
    readonly refusal: CreditNoteRefusalCode,
    readonly invoiceNumber: string,
  ) {
    super(
      `accounting.credit_note.${refusal}`,
      refusal === "credit_not_prepaid"
        ? `La facture ${invoiceNumber} n'a pas été acquittée à l'émission : un remboursement ` +
            "ne s'y crédite pas par un avoir automatique. Le traiter à la main depuis la facture."
        : `Le montant dépasse ce qui reste à créditer sur la facture ${invoiceNumber} : aucun ` +
            "avoir automatique. Vérifier les avoirs déjà émis sur elle, puis le traiter à la main.",
    );
  }
}
