import type { SubstitutionArticlesPayload } from "@lfd/contracts";

/** L'aperçu d'un remplacement d'article, avant de le proposer (`plan-pointage-avant-facture.md`, § 35, partie 7). */
export class PreviewSubstitutionQuery {
  constructor(
    readonly orderId: string,
    /** L'article remplacé, et le remplaçant. */
    readonly articles: SubstitutionArticlesPayload,
  ) {}
}
