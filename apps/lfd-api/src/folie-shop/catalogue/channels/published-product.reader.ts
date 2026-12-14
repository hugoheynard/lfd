import type { LocalizedText } from "../shared/domain/localized-text.js";
import type { FittingView, GarmentView } from "../product/domain/ports/product.reader.js";

/** Une déclinaison qu'un client peut choisir : active, pourvue d'un prix. */
export interface PublishedVariantView {
  readonly id: string;
  readonly sku: string;
  readonly size: { readonly id: string; readonly code: string } | null;
  readonly colour: {
    readonly id: string;
    readonly name: LocalizedText;
    /** `#RRGGBB`, la pastille. */
    readonly hex: string;
  } | null;
  readonly format: { readonly id: string; readonly label: LocalizedText } | null;
  /** TTC, en centimes. */
  readonly priceCents: number;
}

/** La fiche d'un produit en ligne, telle que la boutique la montre. */
export interface PublishedProductView {
  readonly id: string;
  readonly slug: string;
  readonly name: LocalizedText;
  readonly categoryId: string;
  /** `null` : la boutique prend le nom, puis le début de la description (§ 5.9). */
  readonly seo: {
    readonly title: LocalizedText | null;
    readonly description: LocalizedText | null;
  };
  /** Celle que la page montre d'abord ; `null` si elle n'est pas choisissable. */
  readonly defaultVariantId: string | null;
  /** Par rang de création. */
  readonly variants: readonly PublishedVariantView[];
  readonly garment: GarmentView;
  readonly fitting: FittingView;
  /** La galerie générale, puis une par couleur de l'axe, dans l'ordre de l'axe (§ 5.8). */
  readonly media: {
    readonly gallery: readonly string[];
    readonly colours: readonly { readonly colourId: string; readonly images: readonly string[] }[];
  };
}

/**
 * Ce qu'une adresse de produit donne à la boutique : la page, ou la
 * redirection permanente d'une ancienne adresse vers la courante (§ 5.9).
 */
export type PublishedProductLookup =
  | { readonly kind: "product"; readonly product: PublishedProductView }
  | { readonly kind: "redirect"; readonly to: string };

/**
 * **La fiche d'un produit en ligne, par son adresse** (`plan-catalogue.md`,
 * § 6, § 8.2) : en un nombre de lectures fixe, quel que soit le nombre de
 * déclinaisons — jamais une par déclinaison.
 */
export abstract class PublishedProductReader {
  /** `null` : adresse inconnue, ou produit qui n'est pas en ligne. */
  abstract bySlug(slug: string): Promise<PublishedProductLookup | null>;
}
