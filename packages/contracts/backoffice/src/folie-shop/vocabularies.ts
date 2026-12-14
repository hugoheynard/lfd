import type { FolieShopCategoryNode } from "./category.js";
import type { FolieShopColourView } from "./colour.js";
import type { FolieShopSizeChartView } from "./size-chart.js";

/**
 * Les vocabulaires de la Folie Shop — tout ce qu'un écran d'administration
 * propose de choisir, en une lecture : `GET /folie-shop/admin/vocabularies`
 * (`documentation/folie-shop/plan-catalogue.md`, § 8.0).
 */

/** Un code d'une liste fermée et son libellé français. */
export interface FolieShopVocabularyEntry {
  readonly code: string;
  readonly label: string;
}

/**
 * Les listes fermées de la fiche textile, telles que le domaine les tient ;
 * aussi servies seules par `GET /folie-shop/admin/garment-vocabulary`.
 */
export interface FolieShopGarmentVocabulary {
  /** Dans l'ordre de l'écran. */
  readonly fibres: readonly FolieShopVocabularyEntry[];
  /** Les familles dans l'ordre de l'étiquette ; au plus un symbole par famille. */
  readonly careFamilies: readonly FolieShopVocabularyEntry[];
  readonly careSymbols: readonly (FolieShopVocabularyEntry & { readonly family: string })[];
  readonly fits: readonly FolieShopVocabularyEntry[];
  /** Par nom français. */
  readonly countries: readonly FolieShopVocabularyEntry[];
  /** Les bornes de la hauteur du mannequin, en centimètres. */
  readonly modelHeightCm: { readonly min: number; readonly max: number };
}

/** `GET /folie-shop/admin/vocabularies` : ce qui est en service, rien d'archivé. */
export interface FolieShopVocabulariesView {
  /** Les grilles en service et leurs tailles, retirées comprises (marquées). */
  readonly sizeCharts: readonly FolieShopSizeChartView[];
  readonly colours: readonly FolieShopColourView[];
  /** L'arbre des catégories en service, dans l'ordre du menu. */
  readonly categories: readonly FolieShopCategoryNode[];
  readonly garment: FolieShopGarmentVocabulary;
}
