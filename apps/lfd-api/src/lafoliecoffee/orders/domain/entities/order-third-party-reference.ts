import {
  InvalidThirdPartyOrderReferenceError,
  ThirdPartyReferenceAlreadyRecordedError,
  ThirdPartyReferenceNotApplicableError,
} from "../errors/third-party-settlement-errors.js";
import type { SettlementVenue } from "../value-objects/settlement-venue.js";
import { ThirdPartySettlement } from "../value-objects/third-party-settlement.js";

/** L'état tel que l'adaptateur le lit et l'écrit, sur la ligne de la commande. */
export interface OrderThirdPartyReferenceSnapshot {
  readonly orderId: string;
  /** Le numéro de la commande, pour les phrases de refus et le journal. */
  readonly reference: string;
  readonly settlementVenue: SettlementVenue | null;
  readonly orderReference: string | null;
}

/**
 * **La référence de l'application tierce d'une commande** — la part de la
 * commande que le geste « Noter la référence » écrit
 * (`commande-particulier-reglee-en-boutique.md`, § 8.2).
 *
 * Ses invariants, image du déclencheur `orders_settlement_venue_frozen` :
 *
 * - **une commande réglée par une application tierce seulement** ;
 * - **une fois** : une référence vide se complète, une référence posée ne se
 *   réécrit pas ;
 * - **une vraie référence** : rognée, non vide, 80 caractères au plus.
 */
export class OrderThirdPartyReference {
  private constructor(private state: OrderThirdPartyReferenceSnapshot) {}

  static fromSnapshot(snapshot: OrderThirdPartyReferenceSnapshot): OrderThirdPartyReference {
    return new OrderThirdPartyReference(snapshot);
  }

  get orderId(): string {
    return this.state.orderId;
  }

  get reference(): string {
    return this.state.reference;
  }

  /**
   * Note la référence donnée par l'application, et la rend telle que rangée.
   *
   * @throws {ThirdPartyReferenceNotApplicableError} pas réglée par une application tierce.
   * @throws {ThirdPartyReferenceAlreadyRecordedError} une référence est déjà notée.
   * @throws {InvalidThirdPartyOrderReferenceError} vide ou trop longue.
   */
  record(raw: string): string {
    const { reference, settlementVenue, orderReference } = this.state;
    if (settlementVenue !== "third_party_app") {
      throw new ThirdPartyReferenceNotApplicableError(reference);
    }
    if (orderReference !== null) {
      throw new ThirdPartyReferenceAlreadyRecordedError(reference, orderReference);
    }
    const recorded = ThirdPartySettlement.referenceOf(raw);
    if (recorded === null) {
      throw new InvalidThirdPartyOrderReferenceError("référence vide");
    }
    this.state = { ...this.state, orderReference: recorded };
    return recorded;
  }

  toSnapshot(): OrderThirdPartyReferenceSnapshot {
    return this.state;
  }
}
