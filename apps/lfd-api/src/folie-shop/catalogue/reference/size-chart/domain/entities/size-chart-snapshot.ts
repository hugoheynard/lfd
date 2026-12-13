import type { LocalizedText } from "../../../../shared/domain/localized-text.js";
import type { ReferenceStatus } from "../../../../shared/domain/reference-status.js";

/** Une mesure à plat, telle qu'elle se range et se relit. */
export interface MeasurementSnapshot {
  readonly name: LocalizedText;
  readonly minMm: number;
  readonly maxMm: number;
}

/** Une taille à plat ; sa position est son rang dans `SizeChartSnapshot.sizes`. */
export interface SizeSnapshot {
  readonly id: string;
  readonly code: string;
  readonly label: LocalizedText | null;
  readonly retired: boolean;
  readonly measurements: readonly MeasurementSnapshot[];
}

/** La grille à plat : ce que l'adaptateur écrit, et ce dont il la reconstitue. */
export interface SizeChartSnapshot {
  readonly id: string;
  readonly name: LocalizedText;
  readonly status: ReferenceStatus;
  /** Dans l'ordre d'affichage. */
  readonly sizes: readonly SizeSnapshot[];
}
