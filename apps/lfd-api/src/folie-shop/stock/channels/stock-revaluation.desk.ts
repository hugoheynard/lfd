/** Un frais d'approche connu après la réception de son conteneur (§ 4.5). */
export interface LateApproachCost {
  readonly costId: string;
  readonly shipmentId: string;
  /** Ce qui a été payé, en centimes d'euro. */
  readonly amountCents: number;
  readonly allocation: "value" | "pieces";
}

/** Un écart de prix sur des pièces entrées par une réception (§ 4.7). */
export interface ReceivedPriceGap {
  readonly receiptId: string;
  readonly orderItemId: string;
  readonly pieces: number;
  /** Prix facturé moins prix commandé, par pièce, en unité mineure de la devise de la commande. */
  readonly unitGapMinor: number;
  /** Le nombre de chiffres de l'unité mineure (ISO 4217). */
  readonly currencyExponent: number;
}

/**
 * **Le comptoir du stock pour un coût connu après coup** (`plan-stock.md`,
 * § 4.5, § 4.7, § 9.2), que le stock publie et implémente : la part des pièces
 * encore en stock revalorise, le reste devient un écart de coût, et les deux
 * redonnent exactement le montant.
 *
 * Contre-passer reprend l'opposé de ce qui a été écrit, article par article :
 * le stock en rend au plus ce que l'original y avait mis, le reste va en écart,
 * et rien n'est effacé. L'appelant tient que le geste n'a lieu qu'une fois.
 *
 * À appeler dans l'unité de travail du geste, APRÈS les verrous des achats
 * (commandes, conteneur) : il prend ceux de la valeur, dans l'ordre des SKU.
 */
export abstract class StockRevaluationDesk {
  /** Répartit le frais par sa clé sur ce que le conteneur a fait entrer. */
  abstract addLateCost(cost: LateApproachCost): Promise<void>;

  abstract reverseLateCost(cost: Pick<LateApproachCost, "costId" | "shipmentId">): Promise<void>;

  /** Convertit chaque écart au taux figé de la réception où les pièces sont entrées. */
  abstract settlePriceGaps(invoiceId: string, gaps: readonly ReceivedPriceGap[]): Promise<void>;

  /** @param gaps les mêmes qu'à la validation : ils disent quelles pièces étaient visées. */
  abstract reversePriceGaps(invoiceId: string, gaps: readonly ReceivedPriceGap[]): Promise<void>;
}
