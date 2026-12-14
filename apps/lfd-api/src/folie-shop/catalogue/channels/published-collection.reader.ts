import type { LocalizedText } from "../shared/domain/localized-text.js";
import type { ProductCard } from "./listing.reader.js";

/** Une collection montrée, ses produits en ligne dans l'ordre choisi. */
export interface PublishedCollectionView {
  readonly id: string;
  readonly slug: string;
  readonly name: LocalizedText;
  readonly coverUrl: string | null;
  readonly seo: {
    readonly title: LocalizedText | null;
    readonly description: LocalizedText | null;
  };
  readonly products: readonly ProductCard[];
}

/** La page, ou la redirection permanente d'une ancienne adresse (§ 5.9, § 5.11). */
export type PublishedCollectionLookup =
  | { readonly kind: "collection"; readonly collection: PublishedCollectionView }
  | { readonly kind: "redirect"; readonly to: string };

/**
 * **Une collection montrée, par son adresse** (`plan-catalogue.md`, § 5.11,
 * § 6) : en service ET dans sa fenêtre, lue au `Clock` — pas de geste
 * « publier », la visibilité se déduit (`isCollectionOnShow`). Ses produits
 * en ligne seulement, dans l'ordre que l'équipe a choisi.
 */
export abstract class PublishedCollectionReader {
  /** `null` : adresse inconnue, ou collection qui n'est pas montrée maintenant. */
  abstract bySlug(slug: string): Promise<PublishedCollectionLookup | null>;
}
