import type { SeatingRef } from "../../../channels/subjects/index.js";
import type { HeldData } from "../services/obsolete-data.js";

export interface ErasedCounts {
  readonly allergies: number;
  readonly celebrations: number;
}

/**
 * **L'effacement des données de santé et des célébrations**, exception nommée à
 * « pas de suppression physique » (`plan-de-table.md`, § 11).
 */
export abstract class ServiceDataEraser {
  /** Les sujets qui gardent quelque chose, après celui-ci, dans un ordre stable. */
  abstract subjectsAfter(after: SeatingRef | null, limit: number): Promise<readonly SeatingRef[]>;

  /** Les références seulement, jamais une réponse. */
  abstract heldBy(subject: SeatingRef): Promise<HeldData>;

  abstract eraseAll(subject: SeatingRef): Promise<ErasedCounts>;

  /**
   * Une réponse ne s'efface que si elle est encore celle de la personne visée :
   * la nouvelle venue a pu répondre depuis {@link heldBy}.
   */
  abstract erase(subject: SeatingRef, obsolete: HeldData): Promise<ErasedCounts>;
}
