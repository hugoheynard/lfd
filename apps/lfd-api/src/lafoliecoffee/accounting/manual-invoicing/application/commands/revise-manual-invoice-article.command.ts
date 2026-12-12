import type { ReviseManualInvoiceArticlePayload } from "@lfd/backoffice-contracts";

/** Modifier un article ; son code ne change pas. */
export class ReviseManualInvoiceArticleCommand {
  constructor(
    readonly articleId: string,
    readonly payload: ReviseManualInvoiceArticlePayload,
    readonly staffId: string,
    readonly intentKey: string,
  ) {}
}
