import type { LocalizedText } from "../../../shared/domain/localized-text.js";
import type { ListedProductStatus } from "../entities/product-snapshot.js";
import type { VariantStatus } from "../entities/variant.js";
import type { ParcelSource } from "../services/effective-parcel.js";
import type { CareSymbol } from "../value-objects/care-instructions.js";
import type { Fibre } from "../value-objects/composition.js";
import type { Fit } from "../value-objects/fit.js";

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

/** La fiche textile : des codes, que `GET /garment-vocabulary` nomme en français. */
export interface GarmentView {
  /** Par part décroissante ; `null` : pas encore dite. */
  readonly composition: readonly { readonly fibre: Fibre; readonly percent: number }[] | null;
  /** Dans l'ordre de l'étiquette. */
  readonly careInstructions: readonly CareSymbol[];
  readonly traceability: {
    readonly weavingCountry: string | null;
    readonly dyeingCountry: string | null;
    readonly makingCountry: string | null;
    readonly recycledPercent: number | null;
  } | null;
}

/** La coupe et ce que porte le mannequin. */
export interface FittingView {
  readonly fit: Fit | null;
  readonly model: { readonly sizeId: string; readonly heightCm: number } | null;
}

/**
 * Les galeries montrées : la générale, puis une par couleur de l'axe, dans
 * l'ordre de l'axe. Celle d'une couleur retirée reste rangée sans paraître ici.
 */
export interface MediaView {
  readonly gallery: readonly string[];
  readonly colours: readonly { readonly colourId: string; readonly images: readonly string[] }[];
}

/** L'adresse de la page et ses textes pour les moteurs de recherche ; `null` : non donnés. */
export interface AddressView {
  readonly slug: string | null;
  /** Les anciennes adresses, qui redirigent vers la courante tant que le produit est en ligne. */
  readonly formerSlugs: readonly string[];
  readonly seo: {
    readonly title: LocalizedText | null;
    readonly description: LocalizedText | null;
  };
}

/** Un produit tel que l'écran d'administration le lit : ses axes et ses déclinaisons. */
export interface ProductView extends AddressView {
  readonly id: string;
  readonly code: string;
  readonly name: LocalizedText;
  readonly categoryId: string;
  /** Le nom de sa catégorie, lu avec le produit : l'écran n'a rien à relire à côté. */
  readonly categoryName: LocalizedText;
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
  readonly garment: GarmentView;
  readonly fitting: FittingView;
  readonly media: MediaView;
}

/** Une ligne de la liste des produits. */
export interface ProductSummaryView {
  readonly id: string;
  readonly code: string;
  readonly name: LocalizedText;
  readonly categoryId: string;
  readonly categoryName: LocalizedText;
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
