import type { FrozenVatShare } from "../../../domain/ports/cycle-orders.reader.js";

/**
 * Une commande interne (un de nos restaurants), telle que son pointage la
 * montre : jamais facturée, elle n'est pas dans l'assiette.
 */
export interface InHouseOrder {
  readonly orderId: string;
  readonly orderNumber: string;
  /** La société qui a commandé. */
  readonly companyId: string;
  /** Le restaurant : le payeur figé à la passation, sinon la société. */
  readonly restaurantCompanyId: string;
  /** `AAAA-MM-JJ` (Paris) : le jour de service demandé. */
  readonly servedOn: string;
  /** `AAAA-MM-JJ` (Paris) : le jour de sa première remise ; `null` : pas encore remise. */
  readonly receivedOn: string | null;
  /** La valeur gardée, TTC en centimes ; `null` : non gardée. */
  readonly offeredValueCents: number | null;
  /** La TVA de cette valeur (`offered_vat_cents`), en centimes ; `null` : non gardée. */
  readonly offeredVatCents: number | null;
  /**
   * Cette TVA par taux (`offered_vat_shares`), en centimes ; `null` : non
   * gardée, ou d'une forme illisible. Pas de HT par taux : il se déduit au
   * total seulement (`OrderOfferedValue`).
   */
  readonly offeredVatShares: readonly FrozenVatShare[] | null;
}

/**
 * **Les commandes des restaurants au pointage** (voir
 * `commandes-a-zero-et-offertes.md`, § 8) : un port à part de
 * l'assiette (`ClosureBoardReader`, `PointableOrdersReader`) et des offertes
 * (`OfferedOrdersReader`). Ce qu'il rend ne se facture ni ne se lote ; il
 * sert la vue par restaurant et le geste qui les pointe.
 */
export abstract class InHouseOrdersReader {
  /**
   * Les commandes internes pas annulées dont le jour de service tombe entre
   * `fromDay` (compris) et `toDay` (exclu), jours de Paris `AAAA-MM-JJ`,
   * remises ou non.
   */
  abstract servedBetween(fromDay: string, toDay: string): Promise<readonly InHouseOrder[]>;
}
