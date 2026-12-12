import type { CreateManualInvoiceArticlePayload } from "@lfd/backoffice-contracts";

/** Créer un article de la facture libre. Rend son identifiant. */
export class CreateManualInvoiceArticleCommand {
  constructor(
    readonly payload: CreateManualInvoiceArticlePayload,
    readonly staffId: string,
    readonly intentKey: string,
  ) {}
}
