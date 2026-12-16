import type { StockLocation } from "../entities/stock-location.js";

/** Le port d'**écriture** de l'emplacement : il rend l'agrégat, adresses comprises, et le reprend en entier. */
export abstract class StockLocationRepository {
  abstract load(id: string): Promise<StockLocation | null>;

  /**
   * L'emplacement, **verrouillé** jusqu'à la fin de l'unité de travail. Un
   * entrepôt se prend AVANT ceux qu'il héberge (`holdWithHost`).
   */
  abstract hold(id: string): Promise<StockLocation | null>;

  /**
   * Ces emplacements et les entrepôts qui les hébergent, **gardés en l'état**
   * jusqu'à la fin de l'unité de travail : aucun ne s'archive ni ne se renomme
   * d'ici là, et autant de gestes qu'on veut les gardent ensemble. C'est ce que
   * prend une écriture qui y pose ou y promet des pièces. Un inconnu n'a pas
   * d'entrée.
   *
   * L'hôte se prend AVANT ceux qu'il héberge, comme à {@link hold} : qui garde
   * un hébergé garde donc son hôte, et un archivage qui tient l'hôte ne peut
   * pas attendre un geste qui l'attend. Les gestes qui tiennent un emplacement
   * par {@link hold} n'attendent aucun verrou de valeur, de solde ni de
   * contingent : celui-ci peut se prendre avant ou après eux.
   */
  abstract keep(ids: readonly string[]): Promise<ReadonlyMap<string, StockLocation>>;

  /**
   * @throws {TransitAlreadyOpenError} la base refuse un second transit.
   * @throws {OnlineAlreadyHostedError} la base refuse un second en-ligne actif pour l'entrepôt.
   * @throws {BinCodeTakenError} la base refuse un code d'adresse déjà pris dans l'emplacement.
   */
  abstract save(location: StockLocation): Promise<void>;
}
