import type { ProductSnapshot } from "../../product/domain/entities/product-snapshot.js";
import type { Fibre } from "../../product/domain/value-objects/composition.js";
import type { Fit } from "../../product/domain/value-objects/fit.js";

/**
 * **Une ligne de la vitrine filtrée** (`plan-catalogue.md`, § 6.3) : une
 * déclinaison en ligne et ce que la boutique filtre sur elle. Tout s'y dérive
 * du produit ; la taille et la couleur restent des identifiants (leurs codes
 * et leurs noms se lisent au référentiel au moment de la lecture, et un
 * renommage n'oblige donc pas à récrire la projection).
 */
export interface ListingRow {
  readonly variantId: string;
  readonly productId: string;
  readonly categoryId: string;
  readonly sku: string;
  readonly sizeId: string | null;
  readonly colourId: string | null;
  /** Le libellé français du format : un format est propre à son produit. */
  readonly formatLabel: string | null;
  readonly fit: Fit | null;
  /** La fibre de plus forte part ; `null` : composition pas dite. */
  readonly mainFibre: Fibre | null;
  /** TTC, en centimes. */
  readonly priceCents: number;
}

/**
 * **Ce que la vitrine montre d'un produit** : rien s'il n'est pas en ligne ;
 * sinon une ligne par déclinaison active pourvue d'un prix — ce qu'un client
 * peut choisir. Une déclinaison arrêtée, supprimée ou sans prix n'y est pas.
 *
 * Pure : le dépôt l'appelle à chaque enregistrement, la reconstruction aussi,
 * et les deux chemins écrivent donc exactement la même chose.
 */
export function listingRowsOf(product: ProductSnapshot): readonly ListingRow[] {
  if (product.status !== "published") {
    return [];
  }
  const mainFibre = product.garment.composition?.lines[0]?.fibre ?? null;
  return product.variants.flatMap((variant) => {
    if (variant.status !== "active" || variant.priceCents === null) {
      return [];
    }
    const format = product.formats.find((candidate) => candidate.id === variant.formatId);
    return [
      {
        variantId: variant.id,
        productId: product.id,
        categoryId: product.categoryId,
        sku: variant.sku,
        sizeId: variant.sizeId,
        colourId: variant.colourId,
        formatLabel: format?.label.fr ?? null,
        fit: product.fitting.fit,
        mainFibre,
        priceCents: variant.priceCents,
      },
    ];
  });
}
