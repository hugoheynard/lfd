import type { RetailSaleMovementKind } from "../entities/retail-sale.js";
import type { RetailSaleAmounts } from "../value-objects/retail-sale-amounts.js";

/** Une vente, ou un de ses mouvements : une écriture de l'export comptable. */
export interface RetailLedgerEntry {
  /** L'identifiant de la vente ou du mouvement. */
  readonly id: string;
  readonly saleId: string;
  readonly kind: "retail_sale" | RetailSaleMovementKind;
  readonly legalEntityId: string;
  readonly orderNumber: string;
  /**
   * `AAAA-MM-JJ` : le jour du retrait ou de la livraison pour une vente, le
   * jour de Paris où il est enregistré pour un mouvement.
   */
  readonly day: string;
  /** Positifs : la sorte dit le sens. */
  readonly amounts: RetailSaleAmounts;
  /** Les comptes qui ont encaissé la vente, ou celui du paiement remboursé. */
  readonly paymentAccounts: readonly string[];
}

/** Ce que les ventes aux particuliers donnent à l'export comptable. */
export abstract class RetailLedgerReader {
  /**
   * Les ventes et mouvements qui ne sont dans aucun fichier, toutes sociétés,
   * dans l'ordre où ils ont été enregistrés, une vente avant ses mouvements.
   *
   * @throws {RetailSaleUnreadableError} une ligne à la forme inconnue.
   */
  abstract pending(): Promise<readonly RetailLedgerEntry[]>;
}
