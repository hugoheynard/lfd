import type { V1ConversionRun } from "../v1-conversion-run.js";

/**
 * Port d'ÉCRITURE de la ligne d'état de la conversion : charger l'agrégat,
 * le garder. La ligne jamais écrite se charge fermée, sans essai.
 */
export abstract class V1ConversionRunRepository {
  abstract load(): Promise<V1ConversionRun>;
  abstract save(run: V1ConversionRun): Promise<void>;
}
