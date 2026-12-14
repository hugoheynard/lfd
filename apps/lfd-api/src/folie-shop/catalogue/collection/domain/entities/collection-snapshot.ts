import type { LocalizedInput, LocalizedText } from "../../../shared/domain/localized-text.js";
import type { ReferenceStatus } from "../../../shared/domain/reference-status.js";

/** La collection à plat : ce que l'adaptateur écrit, et ce dont il la reconstitue. */
export interface CollectionSnapshot {
  readonly id: string;
  readonly name: LocalizedText;
  readonly slug: string;
  /** Les adresses qu'elle a portées, sauf la courante. */
  readonly formerSlugs: readonly string[];
  /** Ses produits, dans l'ordre choisi ; un produit supprimé n'y est plus. */
  readonly productIds: readonly string[];
  readonly startsAt: Date | null;
  readonly endsAt: Date | null;
  /** L'URL de médiathèque de sa couverture, ou `null`. */
  readonly coverUrl: string | null;
  readonly seoTitle: LocalizedText | null;
  readonly seoDescription: LocalizedText | null;
  readonly status: ReferenceStatus;
}

/** Ce qu'une collection neuve reçoit (`Collection.declare`). */
export interface DeclareCollectionInput {
  readonly id: string;
  readonly name: LocalizedInput;
  readonly slug: string;
}
