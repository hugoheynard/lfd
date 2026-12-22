import type { CounterParticularFile } from "../entities/counter-particular-file.js";

/**
 * Port d'**écriture** de la fiche particulier vue du comptoir : la charger,
 * puis la garder après une méthode métier.
 */
export abstract class CounterParticularFileRepository {
  /** La fiche non désactivée de cet identifiant, ou `null`. */
  abstract load(userId: string): Promise<CounterParticularFile | null>;

  /** Garde l'adresse de la fiche. */
  abstract save(file: CounterParticularFile): Promise<void>;
}
