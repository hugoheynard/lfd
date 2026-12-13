import type { LocalizedText } from "../../../../shared/domain/localized-text.js";
import type { ListedReferenceStatus } from "../../../../shared/domain/reference-status.js";

/** Une mesure telle que l'écran la lit. `minMm === maxMm` : une valeur exacte. */
export interface MeasurementView {
  readonly name: LocalizedText;
  readonly minMm: number;
  readonly maxMm: number;
}

export interface SizeView {
  readonly id: string;
  readonly code: string;
  readonly label: LocalizedText | null;
  readonly retired: boolean;
  readonly measurements: readonly MeasurementView[];
}

/** Une grille telle que l'écran d'administration la lit : ses tailles dans l'ordre. */
export interface SizeChartView {
  readonly id: string;
  readonly name: LocalizedText;
  readonly status: ListedReferenceStatus;
  readonly sizes: readonly SizeView[];
}

/**
 * Le port de **lecture** des grilles — distinct du dépôt (ISP) : une liste
 * n'a pas besoin de l'agrégat, et une requête de lecture n'écrit jamais.
 * Les grilles supprimées n'y paraissent pas.
 */
export abstract class SizeChartReader {
  /** Les grilles d'un statut, par nom français. */
  abstract list(status: ListedReferenceStatus): Promise<readonly SizeChartView[]>;

  /** Une grille non supprimée, ou `null`. */
  abstract one(id: string): Promise<SizeChartView | null>;
}
