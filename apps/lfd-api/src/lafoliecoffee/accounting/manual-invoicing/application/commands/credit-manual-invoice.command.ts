import type { CreditManualInvoicePayload } from "@lfd/backoffice-contracts";

/**
 * Émettre l'avoir d'une facture libre. Rend l'identifiant de l'avoir.
 * `intentKey` : la clé que l'écran a fabriquée pour ce geste — un double clic
 * n'émet qu'un avoir, et un avoir émis ne se retire pas.
 */
export class CreditManualInvoiceCommand {
  constructor(
    readonly invoiceId: string,
    readonly payload: CreditManualInvoicePayload,
    readonly staffId: string,
    readonly intentKey: string,
  ) {}
}
