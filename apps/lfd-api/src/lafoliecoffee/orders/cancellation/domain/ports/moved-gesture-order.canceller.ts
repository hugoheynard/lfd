/** Le complément à annuler, la commande dont le bon porte désormais son geste, et qui l'a constaté. */
export interface MovedGestureOrderRequest {
  readonly orderId: string;
  /** L'origine du complément : la commande gardée du doublon. */
  readonly keptOrderId: string;
  /** La fiche staff de l'auteur de la proposition validée. */
  readonly staffUserId: string;
  readonly proposalId: string;
  /** Le motif en toutes lettres, jamais montré au client. */
  readonly reason: string;
}

/**
 * **« Ce complément est ramené sur le bon de son origine »** — le port que les
 * commandes publient pour la revue du bon remis. Le geste vit désormais sur le
 * bon : la commande qui le portait en est le doublon, et s'annule comme tel.
 *
 * Ce n'est pas une annulation ordinaire, dont les gardes refusent une commande
 * remise : la marchandise n'a pas bougé. Ni e-mail, ni colisage, ni livraison —
 * aucun `order.cancelled` ne part. Son bon reste remis, et lisible.
 */
export abstract class MovedGestureOrderCanceller {
  /**
   * Dans l'unité de travail de l'appelant, sous le verrou des DEUX lignes
   * `orders`. Ferme aussi sa ligne d'encaissement.
   *
   * @throws {MovedGestureOrderEngagedError} facturé, relevé ou prélevé.
   * @throws {MovedGestureOrderNotCancelledError} ce n'est pas un complément
   *   « geste » remis de cette origine.
   */
  abstract cancelMovedToNote(request: MovedGestureOrderRequest): Promise<void>;
}
