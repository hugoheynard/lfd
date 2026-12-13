import type { Colour } from "../entities/colour.js";

/** Le port d'**écriture** de la couleur : il rend l'agrégat et le reprend en entier. */
export abstract class ColourRepository {
  /** La couleur, supprimées comprises (c'est l'agrégat qui les refuse), ou `null`. */
  abstract load(id: string): Promise<Colour | null>;

  /**
   * @throws {ColourNameTakenError} la base refuse le nom : une autre saisie
   *         l'a pris entre la vérification du geste et l'écriture.
   */
  abstract save(colour: Colour): Promise<void>;
}
