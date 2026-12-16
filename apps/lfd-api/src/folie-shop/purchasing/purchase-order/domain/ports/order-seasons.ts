/** Les saisons qu'une commande peut servir (`plan-stock.md`, § 10.3 bis). */
export abstract class OrderSeasons {
  /**
   * Le code d'une saison en service, verrouillée jusqu'à la fin du geste.
   *
   * @throws {SeasonNotFoundError | SeasonArchivedError}
   */
  abstract openCode(seasonId: string): Promise<string>;

  /** Le code d'une saison, en service ou archivée. */
  abstract code(seasonId: string): Promise<string>;
}
