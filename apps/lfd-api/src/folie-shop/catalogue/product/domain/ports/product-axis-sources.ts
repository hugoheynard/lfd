import type { ReferenceStatus } from "../../../shared/domain/reference-status.js";

/** Une taille d'une grille, vue par le produit : de quoi la choisir et la nommer dans un SKU. */
export interface SizeFacts {
  readonly id: string;
  readonly code: string;
  readonly retired: boolean;
}

/** Une grille de tailles, vue par le produit. */
export interface SizeChartFacts {
  readonly id: string;
  /** Le nom français, pour un refus. */
  readonly name: string;
  readonly status: ReferenceStatus;
  /** Toutes ses tailles, retirées comprises. */
  readonly sizes: readonly SizeFacts[];
}

/** Une couleur, vue par le produit. */
export interface ColourFacts {
  readonly id: string;
  readonly name: string;
  readonly status: ReferenceStatus;
}

/**
 * Ce que le référentiel sait des valeurs d'axe au moment d'un geste : des
 * **faits** apportés au produit, qui décide (`plan-catalogue.md`, § 5.4).
 */
export interface AxisFacts {
  /** La grille déclarée par le produit (ou proposée), `null` sans axe taille. */
  readonly sizeChart: SizeChartFacts | null;
  /** Les couleurs citées par le geste ou déclarées par le produit. */
  readonly colours: readonly ColourFacts[];
}

/**
 * Le port de lecture du référentiel au service du produit. Étroit (ISP) : ni
 * la liste des grilles, ni l'agrégat. Les supprimées sont rendues : c'est le
 * produit qui les refuse.
 */
export abstract class ProductAxisSources {
  /** La grille et toutes ses tailles, ou `null` si l'identifiant ne désigne rien. */
  abstract sizeChart(id: string): Promise<SizeChartFacts | null>;

  /** Les couleurs connues parmi `ids` ; un identifiant inconnu est absent du résultat. */
  abstract colours(ids: readonly string[]): Promise<readonly ColourFacts[]>;
}
