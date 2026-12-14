import type {
  FolieShopListedStatus,
  FolieShopLocalizedInput,
  FolieShopLocalizedText,
} from "./catalogue-text.js";

/**
 * Les grilles de tailles de la Folie Shop, telles que les routes
 * `/folie-shop/admin/size-charts` les rendent et les reçoivent
 * (`documentation/folie-shop/plan-catalogue.md`, § 5.1).
 */

/** Une mesure du guide. `minMm === maxMm` : une valeur exacte. En millimètres. */
export interface FolieShopMeasurementView {
  readonly name: FolieShopLocalizedText;
  readonly minMm: number;
  readonly maxMm: number;
}

/** Une taille, à son rang dans la grille. Retirée : plus proposée aux nouvelles déclinaisons. */
export interface FolieShopSizeView {
  readonly id: string;
  readonly code: string;
  readonly label: FolieShopLocalizedText | null;
  readonly retired: boolean;
  readonly measurements: readonly FolieShopMeasurementView[];
}

/** Une grille et ses tailles dans l'ordre que la boutique affiche. */
export interface FolieShopSizeChartView {
  readonly id: string;
  readonly name: FolieShopLocalizedText;
  readonly status: FolieShopListedStatus;
  readonly sizes: readonly FolieShopSizeView[];
}

export interface FolieShopSizeInput {
  readonly code: string;
  readonly label?: FolieShopLocalizedInput | null;
}

/** `POST /folie-shop/admin/size-charts`, sous la clé d'intention du geste. */
export interface DeclareFolieShopSizeChartPayload {
  readonly name: FolieShopLocalizedInput;
  readonly sizes: readonly FolieShopSizeInput[];
}

/** `POST …/:id/sizes` : à la fin, ou juste après `after`. */
export interface AddFolieShopSizePayload extends FolieShopSizeInput {
  readonly after?: string;
}

/** Une ligne du guide ; `maxMm` absent pour une valeur exacte. */
export interface FolieShopMeasurementInput {
  readonly name: FolieShopLocalizedInput;
  readonly minMm: number;
  readonly maxMm?: number;
}

/** `PATCH …/:id/sizes/:code/measurements` : la liste entière remplace le guide. */
export interface SetFolieShopMeasurementsPayload {
  readonly measurements: readonly FolieShopMeasurementInput[];
}
