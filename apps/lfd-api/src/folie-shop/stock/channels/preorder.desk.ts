/** Des pièces à venir, promises à une ligne de commande. */
export interface PreorderToPlace {
  /** La référence de la ligne, opaque, comme à `OnlineSaleDesk`. */
  readonly orderLineRef: string;
  /** Le stock du web où le contingent est ouvert (`AvailableStock.source`). */
  readonly sourceId: string;
  readonly sku: string;
  readonly quantity: number;
}

/**
 * **Précommander** (`plan-stock.md`, § 7.2), sur le contingent que l'équipe a
 * ouvert. À appeler dans l'unité de travail de la boutique. La réception sert
 * les précommandes dans leur ordre d'arrivée : leurs pièces deviennent alors
 * une réservation ordinaire de la ligne, que `OnlineSaleDesk` vend ou relâche.
 *
 * 🔴 **Aucun appelant à ce jour** (vérifié le 2026-12-16). La boutique devra
 * fournir (§ 12 bis) : la **date promise** au client (l'arrivée prévue de
 * `IncomingStockReader`, plus son délai de mise en ligne), et ce qu'elle fait
 * d'une précommande non servie (prévenir, rembourser). Elle l'apprend par un
 * abonné durable à `STOCK_DURABLE_FACTS.preordersServed`, qui dit les lignes
 * servies et celles qui attendent encore.
 */
export abstract class PreorderDesk {
  /**
   * @param expiresAt `null` : la précommande ne s'échoit pas.
   * @throws {PreorderUnavailableError} le contingent n'est pas ouvert, ou il n'en reste pas assez.
   * @throws {OrderLineAlreadyPromisedError} la ligne est déjà réservée, précommandée ou partie.
   */
  abstract place(preorder: PreorderToPlace, expiresAt: Date | null): Promise<void>;
}
