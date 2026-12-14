import type { FolieShopLocalizedInput, FolieShopLocalizedText } from "./catalogue-text.js";
import type { FolieShopParcel } from "./category.js";
import type { FolieShopPublicationGap } from "./publication.js";

/**
 * Les produits de la Folie Shop et leurs déclinaisons, tels que les routes
 * `/folie-shop/admin/products` les rendent et les reçoivent
 * (`documentation/folie-shop/plan-catalogue.md`, § 5.4, § 5.7).
 *
 * Les prix sont **TTC, en centimes entiers** ; `null` : pas encore de prix.
 */

/** L'onglet d'un produit : brouillon, en ligne, archivé. Un produit supprimé ne se lit plus (404). */
export type FolieShopProductStatus = "draft" | "published" | "archived";

/** Une déclinaison arrêtée n'est plus vendable mais reste visible sur le produit. */
export type FolieShopVariantStatus = "active" | "discontinued";

/** D'où vient le colis que l'expédition prendra : la déclinaison, ou sa catégorie. */
export type FolieShopParcelSource = "variant" | "category";

export interface FolieShopSupplierReference {
  readonly supplier: string;
  readonly reference: string;
}

/** Une déclinaison telle que l'écran du produit la lit. Les supprimées n'y sont pas. */
export interface FolieShopVariantView {
  readonly id: string;
  readonly sku: string;
  readonly sizeId: string | null;
  readonly colourId: string | null;
  readonly formatId: string | null;
  readonly priceCents: number | null;
  readonly status: FolieShopVariantStatus;
  /** Son colis à elle ; `null` : elle reprend celui de sa catégorie. */
  readonly parcel: FolieShopParcel | null;
  /** Celui que l'expédition prendra ; `null` : aucun, ni à elle ni à sa catégorie. */
  readonly effectiveParcel: (FolieShopParcel & { readonly source: FolieShopParcelSource }) | null;
  readonly gtin: string | null;
  readonly supplierReference: FolieShopSupplierReference | null;
  /** Le prix le plus bas pratiqué pendant les 30 jours qui précèdent la lecture ; `null` : aucun prix posé. */
  readonly lowestPriceCents30d: number | null;
}

/** Un format de l'axe, dans l'ordre du produit ; les retirés n'y sont pas. */
export interface FolieShopFormatView {
  readonly id: string;
  readonly label: FolieShopLocalizedText;
}

/**
 * La fiche textile : des codes de listes fermées, que
 * `GET /folie-shop/admin/garment-vocabulary` nomme en français.
 */
export interface FolieShopGarmentView {
  readonly composition: readonly { readonly fibre: string; readonly percent: number }[] | null;
  readonly careInstructions: readonly string[];
  readonly traceability: {
    readonly weavingCountry: string | null;
    readonly dyeingCountry: string | null;
    readonly makingCountry: string | null;
    readonly recycledPercent: number | null;
  } | null;
}

/** Un produit tel que l'écran d'administration le lit : ses axes et ses déclinaisons. */
export interface FolieShopProductView {
  readonly id: string;
  /** La racine des SKU de ses déclinaisons. */
  readonly code: string;
  readonly name: FolieShopLocalizedText;
  readonly categoryId: string;
  readonly categoryName: FolieShopLocalizedText;
  readonly status: FolieShopProductStatus;
  readonly productionReference: {
    readonly reference: string;
    readonly workshop: string | null;
  } | null;
  readonly axes: {
    readonly sizeChartId: string | null;
    readonly colourIds: readonly string[];
    readonly formats: readonly FolieShopFormatView[];
  };
  /** `null` tant qu'aucune déclinaison n'a été créée. */
  readonly defaultVariantId: string | null;
  /** Par rang de création. */
  readonly variants: readonly FolieShopVariantView[];
  readonly garment: FolieShopGarmentView;
  readonly fitting: {
    readonly fit: string | null;
    readonly model: { readonly sizeId: string; readonly heightCm: number } | null;
  };
  readonly media: {
    readonly gallery: readonly string[];
    readonly colours: readonly { readonly colourId: string; readonly images: readonly string[] }[];
  };
  readonly slug: string | null;
  readonly formerSlugs: readonly string[];
  readonly seo: {
    readonly title: FolieShopLocalizedText | null;
    readonly description: FolieShopLocalizedText | null;
  };
  /** Le même calcul que `GET …/publication-gaps` ; vide : publiable, ou en ligne et complet. */
  readonly publicationGaps: readonly FolieShopPublicationGap[];
}

/** Une ligne de la liste des produits. */
export interface FolieShopProductSummaryView {
  readonly id: string;
  readonly code: string;
  readonly name: FolieShopLocalizedText;
  readonly categoryId: string;
  readonly categoryName: FolieShopLocalizedText;
  readonly status: FolieShopProductStatus;
  /** Les déclinaisons non supprimées. */
  readonly variantCount: number;
}

/** Un format sans `id` est neuf ; avec, il reprend un format du produit. */
export interface FolieShopFormatInput {
  readonly id?: string;
  readonly label: FolieShopLocalizedInput;
}

/** `PATCH …/:id/axes` : les trois axes, entiers. Retirer un axe qu'une déclinaison utilise est refusé. */
export interface DeclareFolieShopProductAxesPayload {
  readonly sizeChartId: string | null;
  readonly colourIds: readonly string[];
  readonly formats: readonly FolieShopFormatInput[];
}

/**
 * `POST /folie-shop/admin/products`, sous la clé d'intention du geste.
 * `axes` absents : un produit sans axe, qui naît avec sa déclinaison unique.
 */
export interface DraftFolieShopProductPayload {
  readonly name: FolieShopLocalizedInput;
  readonly categoryId: string;
  readonly axes?: DeclareFolieShopProductAxesPayload;
  readonly slug?: string;
}

/** `POST …/:id/variants/generate` : ne crée que les combinaisons absentes. */
export interface GenerateFolieShopVariantsPayload {
  readonly sizeIds: readonly string[];
  readonly colourIds: readonly string[];
  readonly formatIds: readonly string[];
  readonly priceCents: number | null;
}

/** `PATCH …/:id/variants/prices` : un prix pour plusieurs déclinaisons du produit. */
export interface ChangeFolieShopVariantPricesPayload {
  readonly variantIds: readonly string[];
  readonly priceCents: number;
}

/** La réponse de la génération : les déclinaisons créées, vide si toutes existaient. */
export interface FolieShopGeneratedVariantsView {
  readonly ids: readonly string[];
}

/** `PATCH …/:id/category`. */
export interface MoveFolieShopProductPayload {
  readonly categoryId: string;
}

/** `PATCH …/:id/production-reference` : `null` efface. */
export interface SetFolieShopProductionReferencePayload {
  readonly productionReference: {
    readonly reference: string;
    readonly workshop: string | null;
  } | null;
}

/** `PATCH …/variants/:variantId/package` : `null` reprend le colis de la catégorie. */
export interface SetFolieShopVariantPackagePayload {
  readonly parcel: FolieShopParcel | null;
}

/** `PATCH …/variants/:variantId/barcode` : `null` efface. */
export interface SetFolieShopVariantBarcodePayload {
  readonly gtin: string | null;
}

/** `PATCH …/variants/:variantId/supplier-reference` : `null` efface. */
export interface SetFolieShopVariantSupplierReferencePayload {
  readonly supplierReference: FolieShopSupplierReference | null;
}

/** `PATCH …/:id/default-variant`. */
export interface SetFolieShopDefaultVariantPayload {
  readonly variantId: string;
}
