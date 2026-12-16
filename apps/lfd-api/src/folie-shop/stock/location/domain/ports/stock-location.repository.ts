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
   * @throws {TransitAlreadyOpenError} la base refuse un second transit.
   * @throws {OnlineAlreadyHostedError} la base refuse un second en-ligne actif pour l'entrepôt.
   * @throws {BinCodeTakenError} la base refuse un code d'adresse déjà pris dans l'emplacement.
   */
  abstract save(location: StockLocation): Promise<void>;
}
