import type { Season } from "../entities/season.js";

/** Le port d'**écriture** de la saison : il rend l'agrégat, assortiment compris, et le reprend en entier. */
export abstract class SeasonRepository {
  /**
   * Verrouille la saison jusqu'à la fin du geste : son budget se lit et deux
   * commandes s'y confrontent l'une après l'autre.
   */
  abstract load(id: string): Promise<Season | null>;

  /** @throws {SeasonCodeTakenError} une autre saison, archivée ou non, porte ce code. */
  abstract save(season: Season): Promise<void>;
}
