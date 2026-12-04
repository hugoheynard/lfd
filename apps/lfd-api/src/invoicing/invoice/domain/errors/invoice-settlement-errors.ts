import { BusinessError } from "../../../../platform/shared/errors/app-error.js";

/** Le code du refus : une facture n'est réglée par virement qu'une fois. */
export type InvoiceSettlementRefusalCode = "invoice_already_settled";

/**
 * **Le règlement est refusé** avant toute écriture : la facture porte déjà
 * un règlement par virement au registre du bloc. L'application le traduit
 * avec les mots de son écran ; ce message-ci sert au journal technique d'un
 * appelant qui l'aurait laissé passer.
 */
export class InvoiceSettlementRefusedError extends BusinessError {
  readonly refusal: InvoiceSettlementRefusalCode = "invoice_already_settled";

  constructor(
    readonly invoiceId: string,
    readonly invoiceNumber: string,
  ) {
    super(
      "invoicing.settlement.invoice_already_settled",
      `La facture ${invoiceNumber} est déjà réglée par un virement reçu : elle ne se règle ` +
        "pas deux fois. Vérifier le relevé avant de la retirer du virement.",
    );
  }
}
