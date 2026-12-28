import type { SpaceChoice, SpaceHolder } from "../entities/space-choice.js";

/** Le port d'écriture. Le propriétaire a déjà passé le mur, chez l'appelant. */
export abstract class SpaceChoiceRepository {
  /** Verrouillé jusqu'à la fin du geste ; jamais écrit, il se rend vide. */
  abstract load(holder: SpaceHolder, legalEntityId: string): Promise<SpaceChoice>;

  abstract save(choice: SpaceChoice): Promise<void>;
}
