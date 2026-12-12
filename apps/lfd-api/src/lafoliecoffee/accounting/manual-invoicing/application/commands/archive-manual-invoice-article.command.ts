/** Archiver un article : il n'est plus proposé à la saisie. */
export class ArchiveManualInvoiceArticleCommand {
  constructor(
    readonly articleId: string,
    readonly staffId: string,
    readonly intentKey: string,
  ) {}
}
