/** Comment la commande rejoint le client. Retirée : la source est la boutique choisie. */
export type OrderLineDelivery = "shipping" | "pickup";

/** Une ligne de commande, et d'où elle se sert. */
export interface OrderLineToReserve {
  /** La référence de la ligne, opaque : le stock ne la lit jamais. Ni nom, ni adresse, ni e-mail. */
  readonly orderLineRef: string;
  /** Une source d'`AvailableStockReader`. */
  readonly sourceId: string;
  readonly delivery: OrderLineDelivery;
  /** Un article, ou un kit virtuel : ses composants se réservent alors. */
  readonly sku: string;
  readonly quantity: number;
}

/** Des pièces d'un article prises à une adresse. */
export interface PickedPieces {
  readonly sku: string;
  readonly locationId: string;
  readonly binId: string;
  readonly quantity: number;
}

/**
 * **Le comptoir du stock pour la vente en ligne** (`plan-stock.md`, § 5.4,
 * § 7.4), que le stock publie et implémente. Aucune route ne l'expose : il
 * s'appelle dans l'unité de travail de la boutique, donc sa commande et le
 * stock changent ensemble ou pas du tout.
 *
 * 🔴 **Aucun appelant à ce jour** (vérifié le 2026-12-16). La boutique devra
 * fournir (§ 12 bis) :
 *
 * - une **référence de ligne** stable du panier à la commande. Si elle change,
 *   la boutique relâche l'ancienne et réserve la nouvelle dans la même
 *   transaction : personne ne prend la pièce entre les deux ;
 * - l'**échéance** d'un panier, et le moment où elle le réserve. Une commande
 *   payée se réserve sans échéance ;
 * - l'appel à {@link sell} quand la ligne part ;
 * - un **abonné durable** à `STOCK_DURABLE_FACTS.orderLineRerouted` et
 *   `orderLineUnserved` : une vente au comptoir ou un inventaire peut déplacer
 *   une réservation, et c'est elle qui prévient le client.
 */
export abstract class OnlineSaleDesk {
  /**
   * Réserve des lignes, tout ou rien, dans la limite de ce que le web peut voir.
   *
   * @param expiresAt `null` : la réservation ne s'échoit pas.
   * @throws {OrderLineAlreadyPromisedError} une ligne a une promesse en cours, ou est partie ;
   *         une promesse échue ne compte plus.
   * @throws {SourceNotOpenError} cette source ne sert pas ainsi la vente en ligne.
   * @throws {StockUnavailableError | VirtualKitUnavailableError} une pièce manque.
   */
  abstract reserve(lines: readonly OrderLineToReserve[], expiresAt: Date | null): Promise<void>;

  /**
   * Rend ce que ces lignes tiennent, réservations et précommandes : quand elle
   * rend la main, plus rien ne leur est promis. Sans effet sur ce qui est parti
   * ou déjà rendu.
   *
   * À appeler **une fois** par transaction, avec toutes les lignes : c'est ce
   * qui range deux annulations croisées l'une derrière l'autre.
   */
  abstract release(orderLineRefs: readonly string[]): Promise<void>;

  /**
   * Fait sortir les pièces d'une ligne et consomme sa réservation. **Une fois
   * par ligne** : rejouée, elle ne refait rien.
   *
   * @param picked d'où les pièces ont été prises ; absent, le stock choisit les adresses.
   * @throws {NoLiveReservationError} la ligne n'a plus rien de réservé.
   * @throws {OrderLineStillPreorderedError} des pièces de la ligne ne sont pas encore arrivées.
   */
  abstract sell(orderLineRef: string, picked?: readonly PickedPieces[]): Promise<void>;
}
