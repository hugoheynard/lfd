import type { SizeCurve, SizeWeight } from "../entities/size-curve.js";

/** Le port d'**écriture** des courbes de tailles. */
export abstract class SizeCurveRepository {
  /** Retirée comprise ; `null` : jamais saisie. */
  abstract load(categoryId: string): Promise<SizeCurve | null>;

  abstract save(curve: SizeCurve): Promise<void>;
}

/** Le port de **lecture** des courbes en vigueur, par catégorie. */
export abstract class SizeCurveReader {
  abstract all(): Promise<ReadonlyMap<string, readonly SizeWeight[]>>;
}
