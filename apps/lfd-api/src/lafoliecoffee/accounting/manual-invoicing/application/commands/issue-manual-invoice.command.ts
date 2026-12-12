import type { IssueManualInvoicePayload } from "../issue-manual-invoice.payload.js";

/**
 * Émettre une facture libre. Rend l'identifiant de la facture.
 * `intentKey` : la clé que l'écran a fabriquée pour ce geste — un double clic
 * n'émet qu'une facture, et une facture émise ne se retire pas.
 */
export class IssueManualInvoiceCommand {
  constructor(
    readonly payload: IssueManualInvoicePayload,
    readonly staffId: string,
    readonly intentKey: string,
  ) {}
}
