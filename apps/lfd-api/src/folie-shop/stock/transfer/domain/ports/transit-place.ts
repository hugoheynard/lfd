import type { StockPlace } from "../../../ledger/domain/stock-posting-line.js";

/** Le transit de la société et son unique adresse ; `null` tant que personne ne l'a ouvert. */
export abstract class TransitPlace {
  abstract find(): Promise<StockPlace | null>;
}
