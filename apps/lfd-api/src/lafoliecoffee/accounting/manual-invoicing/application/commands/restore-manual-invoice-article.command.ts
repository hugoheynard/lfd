/** Restaurer un article archivé : il est de nouveau proposé. */
export class RestoreManualInvoiceArticleCommand {
  constructor(
    readonly articleId: string,
    readonly staffId: string,
    readonly intentKey: string,
  ) {}
}
