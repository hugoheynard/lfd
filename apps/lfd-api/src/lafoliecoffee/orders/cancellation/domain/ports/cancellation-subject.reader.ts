import type { OrderStatus, PaymentStatus } from "@lfd/contracts";

import type { RefundPosition } from "../../../domain/value-objects/refund-position.js";
import type { OrderSupply } from "../../../domain/value-objects/order-supply.js";
import type { IntendedSettlement } from "../../../domain/value-objects/intended-settlement.js";
import type { SettlementVenue } from "../../../domain/value-objects/settlement-venue.js";
import type { OfferMark } from "../../../domain/services/settlement-regime.js";

/**
 * **Une commande, vue de l'annulation staff** — ce que la règle lit, et ce
 * que le geste emporte (l'intention Stripe, le bon de fidélité, l'auteur).
 */
export interface CancellationSubject {
  readonly orderId: string;
  readonly orderNumber: string;
  readonly placedByUserId: string;
  /**
   * La société de la commande, ou `null` : commande personnelle. Lue pour
   * l'autorisation du plan A1 (`cancellationAllowanceOf`).
   */
  readonly companyId: string | null;
  /**
   * Retrait ou livraison — lu SOUS le verrou de la ligne `orders` par le
   * geste : une livraison inscrite ne se retire jamais (plan A1, § 1 point 3 ;
   * on ne défait ni bac ni tournée).
   */
  readonly fulfillmentMethod: "pickup" | "delivery";
  /**
   * D'où vient la marchandise (plan du jour J, §12, lot L4) : une commande
   * prise sur la vitrine n'a jamais été inscrite au fournil, son annulation
   * ne passe pas par son guichet — elle rend sa part au stock en retombant
   * hors des prélèvements.
   */
  readonly supply: OrderSupply;
  readonly status: OrderStatus;
  readonly paymentStatus: PaymentStatus;
  readonly totalCents: number;
  /** Où le règlement se fait hors de chez nous (`SettlementVenue`), ou `null`. */
  readonly settlementVenue: SettlementVenue | null;
  /** Le règlement voulu à la passation, `null` avant la colonne. */
  readonly intendedSettlement: IntendedSettlement | null;
  /**
   * Offerte par l'équipe, ou commande interne d'un de nos restaurants : rien
   * n'est dû ni facturé (`la-commande-offerte.md`).
   */
  readonly offered: OfferMark;
  /** `AAAA-MM-JJ`, ou `null` : commande sans jour de service. */
  readonly serviceDay: string | null;
  /** L'instant d'une annulation staff ; `null` pour une annulation automatique. */
  readonly cancelledAt: Date | null;
  readonly stripePaymentIntentId: string | null;
  readonly loyaltyVoucherId: string | null;
  /**
   * Ce qui reste à rendre et ce qui est en vol, lu à la position du bloc
   * `card-payment` (lot P1.c) avec la commande — sous le verrou de sa ligne
   * quand c'est `lock()` qui lit (lot C4, C4.4, C4.6).
   */
  readonly refunds: RefundPosition;
}

/**
 * Port de **lecture**, sans verrou : le premier regard du geste (refus
 * immédiats, avant tout appel à Stripe) et l'affichage du détail staff. La
 * décision se reprend sous verrou par `OrderCancellationRepository.lock`.
 */
export abstract class CancellationSubjectReader {
  abstract find(orderId: string): Promise<CancellationSubject | null>;
}
