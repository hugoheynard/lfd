import type { V1ConversionRunSnapshot } from "../v1-conversion-run.js";

/** Port de LECTURE de la ligne d'état, pour la page (ISP : pas le dépôt). */
export abstract class V1ConversionStateReader {
  abstract read(): Promise<V1ConversionRunSnapshot>;
}
