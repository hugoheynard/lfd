import type { StockPlace } from "../../ledger/domain/stock-posting-line.js";

/** Une ligne de commande reçue, ce qu'elle a valu et le taux figé de sa devise. */
export interface EnteredLine {
  readonly orderItemId: string;
  readonly sku: string;
  /** Abîmé compris : il a été payé. */
  readonly pieces: number;
  readonly goodsMillicents: bigint;
  readonly perEuroMicros: bigint;
}

/**
 * Une réception validée, vue d'un coût tardif : les lignes qui ont reçu des
 * pièces, sans le hors commande, qui ne porte aucun coût (`plan-stock.md`, § 5.6).
 */
export interface EnteredReceipt {
  readonly id: string;
  /** L'adresse de naissance de l'entrepôt : où s'écrit une revalorisation. */
  readonly place: StockPlace;
  readonly lines: readonly EnteredLine[];
}
