import type { WriteOff } from "../entities/write-off.js";

/** Le port d'**écriture** de la perte. */
export abstract class WriteOffRepository {
  /** Verrouille la perte jusqu'à la fin de l'unité de travail : une seule décision l'emporte. */
  abstract load(id: string): Promise<WriteOff | null>;

  abstract save(writeOff: WriteOff): Promise<void>;
}
