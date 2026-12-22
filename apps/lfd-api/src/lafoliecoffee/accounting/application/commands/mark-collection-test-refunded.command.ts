/** « Marqué remboursé » (`prelevement-sepa.md` § 7 bis). */
export class MarkCollectionTestRefundedCommand {
  constructor(
    readonly testId: string,
    /** `AAAA-MM-JJ` — le jour du virement rendu à l'établissement. */
    readonly refundedOn: string,
    readonly staffUserId: string,
  ) {}
}
