/**
 * Une commande offerte remise, telle que le pointage la montre : jamais
 * facturée, elle n'est pas dans l'assiette.
 */
export interface OfferedOrder {
  readonly orderId: string;
  readonly orderNumber: string;
  /** La société qui a commandé. */
  readonly companyId: string;
  /** Le payeur figé à la passation ; `null` : celui que suit la société. */
  readonly billedCompanyId: string | null;
  readonly placedAt: Date;
  /** `AAAA-MM-JJ` (Paris) : le jour de sa première remise. */
  readonly receivedOn: string;
  /** La valeur offerte gardée, TTC en centimes ; `null` : non gardée. */
  readonly offeredValueCents: number | null;
}

/**
 * **Les offertes au pointage** (plan `plan-commandes-a-zero-et-offertes.md`,
 * § 2.6) : un port à part de l'assiette (`ClosureBoardReader`,
 * `PointableOrdersReader`). Ce qu'il rend ne se facture, ne se lote et ne se
 * pointe pas ; il ne sert qu'à ouvrir les gestes d'une offerte sous son
 * client.
 */
export abstract class OfferedOrdersReader {
  /**
   * Les offertes d'une société (les commandes internes écartées), pas
   * annulées, remises entre `fromDay` (compris) et `toDay` (exclu), jours de
   * Paris `AAAA-MM-JJ` ; comptes du comptoir écartés.
   */
  abstract handedOverBetween(fromDay: string, toDay: string): Promise<readonly OfferedOrder[]>;
}
