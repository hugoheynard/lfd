import type { LocalizedText } from "../../../shared/domain/localized-text.js";
import type { ListedProductStatus } from "../entities/product-snapshot.js";
import type { VariantStatus } from "../entities/variant.js";
import type { ParcelSource } from "../services/effective-parcel.js";

/** Un colis : millimètres et grammes entiers. */
export interface ParcelView {
  readonly lengthMm: number;
  readonly widthMm: number;
  readonly heightMm: number;
  readonly weightGrams: number;
}

/** Une déclinaison telle que l'écran du produit la lit. Les supprimées n'y sont pas. */
export interface VariantView {
  readonly id: string;
  readonly sku: string;
  readonly sizeId: string | null;
  readonly colourId: string | null;
  readonly formatId: string | null;
  /** TTC en centimes ; `null` : pas encore de prix. */
  readonly priceCents: number | null;
  readonly status: Exclude<VariantStatus, "deleted">;
  /** Son colis à elle ; `null` : elle reprend celui de sa catégorie. */
  readonly parcel: ParcelView | null;
  /** Celui que l'expédition prendra, et d'où il vient ; `null` : aucun, ni à elle ni à sa catégorie. */
  readonly effectiveParcel: (ParcelView & { readonly source: ParcelSource }) | null;
  /** Le code-barres tel que saisi. */
  readonly gtin: string | null;
  readonly supplierReference: { readonly supplier: string; readonly reference: string } | null;
}

/** Un produit tel que l'écran d'administration le lit : ses axes et ses déclinaisons. */
export interface ProductView {
  readonly id: string;
  readonly code: string;
  readonly name: LocalizedText;
  readonly categoryId: string;
  readonly status: ListedProductStatus;
  readonly productionReference: {
    readonly reference: string;
    readonly workshop: string | null;
  } | null;
  readonly axes: {
    readonly sizeChartId: string | null;
    readonly colourIds: readonly string[];
    /** Les formats de l'axe, dans l'ordre ; les retirés n'y sont pas. */
    readonly formats: readonly { readonly id: string; readonly label: LocalizedText }[];
  };
  /** `null` tant qu'aucune déclinaison n'a été créée. */
  readonly defaultVariantId: string | null;
  /** Par rang de création. */
  readonly variants: readonly VariantView[];
}

/** Une ligne de la liste des produits. */
export interface ProductSummaryView {
  readonly id: string;
  readonly code: string;
  readonly name: LocalizedText;
  readonly categoryId: string;
  readonly status: ListedProductStatus;
  /** Les déclinaisons non supprimées. */
  readonly variantCount: number;
}

/** Ce que la liste filtre : un onglet, et une catégorie si on la choisit. */
export interface ProductListFilter {
  readonly status: ListedProductStatus;
  readonly categoryId: string | null;
}

/**
 * Le port de **lecture** des produits, distinct du dépôt (ISP). Les produits
 * supprimés n'y paraissent pas.
 */
export abstract class ProductReader {
  /** Les produits d'un onglet, par nom français. */
  abstract list(filter: ProductListFilter): Promise<readonly ProductSummaryView[]>;

  /** Un produit non supprimé, ou `null`. */
  abstract one(id: string): Promise<ProductView | null>;
}
