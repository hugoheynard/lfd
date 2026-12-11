/** Cherche à nouveau le code NAF des sociétés qui ont un SIRET et pas de code. */
export class SweepMissingNafCommand {}

/** Le compte rendu du passage : la seule observabilité d'un déclenchement machine. */
export interface MissingNafReport {
  /** Les sociétés sans code au début du passage. */
  readonly missing: number;
  readonly tried: number;
  readonly filled: number;
}
