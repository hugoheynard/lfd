import type { LocalizedText } from "../../../shared/domain/localized-text.js";
import type { SeoText } from "../../../shared/domain/seo-text.js";
import type { PriceChange } from "../services/lowest-price.js";
import type { ProductionReference } from "../value-objects/references.js";
import type { ProductFormat } from "./product-axes.js";
import type { ProductGalleries } from "./product-galleries.js";
import type { Fitting, GarmentSheet } from "./product-presentation.js";
import type { Variant } from "./variant.js";

/**
 * Où en est un produit (`plan-catalogue.md`, § 5.7) :
 *
 * - `draft` : en préparation, modifiable ;
 * - `published` : en ligne, dans la boutique ; il y entre par la règle de
 *   publication (§ 5.6) et reste modifiable sous elle ;
 * - `archived` : fin de vie, se consulte dans l'onglet « Archivés » et se
 *   restaure en brouillon ;
 * - `deleted` : sorti de tous les écrans, depuis l'archive seulement ; seul le
 *   journal le garde. La ligne reste, ses SKU ne reviennent jamais.
 */
export const PRODUCT_STATUSES = ["draft", "published", "archived", "deleted"] as const;
export type ProductStatus = (typeof PRODUCT_STATUSES)[number];

/** Ce qu'un écran liste : jamais les supprimés. */
export type ListedProductStatus = Exclude<ProductStatus, "deleted">;

/** Le produit à plat : ce que l'adaptateur écrit, et ce dont il le reconstitue. */
export interface ProductSnapshot {
  readonly id: string;
  readonly code: string;
  readonly name: LocalizedText;
  readonly categoryId: string;
  readonly status: ProductStatus;
  readonly sizeChartId: string | null;
  /** Les couleurs de l'axe, dans l'ordre. */
  readonly colourIds: readonly string[];
  /** Les formats de l'axe dans l'ordre, puis les retirés. */
  readonly formats: readonly ProductFormat[];
  /** Toutes ses déclinaisons, supprimées comprises, par rang de création. */
  readonly variants: readonly Variant[];
  /** `null` tant qu'aucune déclinaison n'a été créée (un produit né avec ses axes). */
  readonly defaultVariantId: string | null;
  /** Les prix posés par le geste en cours, à ajouter à l'historique ; vide à la relecture. */
  readonly priceChanges: readonly PriceChange[];
  /** Pour ce que la Folie Shop produit ; `null` : aucune. */
  readonly productionReference: ProductionReference | null;
  readonly garment: GarmentSheet;
  readonly fitting: Fitting;
  /** Galeries de couleurs retirées de l'axe comprises : elles restent rattachées (§ 5.8). */
  readonly galleries: ProductGalleries;
  /** L'adresse courante ; `null` : pas encore donnée (exigée à la publication). */
  readonly slug: string | null;
  /** Les adresses portées avant la courante, qui redirigent vers elle. */
  readonly formerSlugs: readonly string[];
  readonly seo: SeoText;
}
