/** Un bon dont la remise n'est pas constatée, son jour passé. */
export interface UnconfirmedDelivery {
  readonly orderId: string;
  readonly orderNumber: string;
  /** `null` : la commande d'un particulier. */
  readonly companyId: string | null;
  /** La raison sociale, ou le nom du particulier. */
  readonly companyName: string;
  /** L'enseigne, le nom commercial ; `""` quand la société n'en a pas. */
  readonly companyTradeName: string;
  /** `AAAA-MM-JJ` — le jour de retrait ou de livraison demandé. */
  readonly serviceDay: string;
  readonly fulfillmentMethod: "pickup" | "delivery";
  /** Le total commandé HT (`orderPretaxCents`, la règle du bon imprimé). */
  readonly totalHtCents: number;
  /** La passation — ce qui choisit le payeur d'un site (`billedPayerOf`). */
  readonly placedAt: Date;
  /** Le payeur figé sur le bon ; `null` : celui que suit le site à la passation. */
  readonly billedCompanyId: string | null;
  /** Remise en partie, pas soldée (E6c2) : « en attente du reste ». */
  readonly awaitingRemainder: boolean;
  /** `AAAA-MM-JJ` — le jour du prochain reste vivant (E7, choix 18) ; `null` : aucun. */
  readonly remainderPlannedOn: string | null;
}

/**
 * **Les bons à constater** (lot ZL) — lecture seule. Ce sont les bons que
 * l'assiette de la facture n'a pas encore le droit de prendre (pas de
 * `settled_on`) alors que leur jour est passé : ni facturés, ni prélevés
 * tant que personne n'a constaté leur remise — ou ne les a annulés. La vente
 * d'un particulier attend de la même façon.
 */
export abstract class UnconfirmedDeliveriesReader {
  /**
   * Les bons au compte, payés par carte ou payés en ligne par un particulier, non annulés, pas soldés (`settled_on` nul), dont le jour
   * demandé est STRICTEMENT antérieur à `day` — du plus ancien au plus récent.
   *
   * @param day `AAAA-MM-JJ`, aujourd'hui à Paris.
   */
  abstract servedBefore(day: string): Promise<readonly UnconfirmedDelivery[]>;
}
