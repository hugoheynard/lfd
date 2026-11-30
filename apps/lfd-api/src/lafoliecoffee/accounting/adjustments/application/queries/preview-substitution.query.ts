import type { SubstitutionArticlesPayload, SubstitutionPricing } from "@lfd/contracts";

/** L'aperçu d'un remplacement d'article, avant de le proposer (`le-pointage-et-les-rattrapages.md`, partie 7). */
export class PreviewSubstitutionQuery {
  constructor(
    readonly orderId: string,
    /** L'article remplacé, et le remplaçant. */
    readonly articles: SubstitutionArticlesPayload,
    /** Le prix choisi : au prix de l'article d'origine, ou du remplacement. */
    readonly pricing: SubstitutionPricing,
  ) {}
}
