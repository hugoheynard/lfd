/** Le prix d'un article de commande, par pièce, dans sa devise. */
export interface PurchasePrice {
  readonly unitPriceMinor: number;
  readonly currencyCode: string;
  /** Le nombre de chiffres de l'unité mineure (ISO 4217) : 2 pour le dollar, 0 pour le yen. */
  readonly currencyExponent: number;
}

/** Un frais d'approche du conteneur, et comment il se répartit (§ 4.5). */
export interface ApproachCost {
  /** Ce qui a été payé, en centimes d'euro. */
  readonly amountCents: number;
  readonly allocation: "value" | "pieces";
}

/** Ce que le conteneur a coûté, lu sous son verrou. */
export interface HeldPurchase {
  /** Par article de commande. */
  readonly prices: ReadonlyMap<string, PurchasePrice>;
  readonly costs: readonly ApproachCost[];
}

/** Le reçu d'un article de commande, abîmé compris. */
export interface ReceivedPieces {
  readonly orderItemId: string;
  readonly pieces: number;
  /** Le conteneur ne l'annonçait pas : l'équipe l'a rattaché à cette commande. */
  readonly attached: boolean;
}

/**
 * **Le comptoir des achats pour une réception** (`plan-stock.md`, § 5.6),
 * que le stock déclare et que les achats implémentent, sur le modèle de
 * `BinDesk`. Les deux gestes s'appellent dans l'unité de travail de la
 * validation : le conteneur passe reçu avec l'entrée au stock, ou pas du tout.
 *
 * Les montants ne sortent d'ici que pour valoriser l'entrée ; la réponse
 * d'une route du stock n'en porte aucun.
 */
export abstract class PurchaseReceiptDesk {
  /**
   * Verrouille les commandes puis le conteneur jusqu'à la fin de l'unité de
   * travail, et rend ses prix et ses frais : aucun frais ne s'ajoute entre
   * la répartition et l'écriture. À appeler AVANT d'écrire au stock.
   */
  abstract hold(shipmentId: string, orderItemIds: readonly string[]): Promise<HeldPurchase>;

  /**
   * Le conteneur est reçu : son état, le reçu de chaque article, et les
   * commandes dont tout est arrivé se soldent.
   */
  abstract receive(shipmentId: string, received: readonly ReceivedPieces[]): Promise<void>;
}
