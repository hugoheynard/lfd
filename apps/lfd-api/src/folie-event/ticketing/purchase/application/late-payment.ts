import { Injectable } from "@nestjs/common";

import type { SubjectPaidOutcome } from "../../../../payment/channels/subjects/index.js";
import type { LockedEvent } from "../../../programme/channels/index.js";
import { PaidSeats } from "../../seats/domain/ports/paid-seats.js";
import { paidHoldsOf } from "../../selection/domain/paid-holds.js";
import { SelectionRepository } from "../../selection/domain/ports/selection.repository.js";
import { holdsAtPaidPrice } from "../../selection/domain/promo-use.js";
import { isResale } from "../../selection/domain/seat-hold.js";
import type { Selection } from "../../selection/domain/selection.js";
import { PurchaseRepository } from "../domain/ports/purchase.repository.js";
import type { Purchase, PurchaseFulfilment } from "../domain/purchase.js";
import { claimsOfHolds } from "../domain/purchase-tickets.js";
import { PurchaseBell } from "./purchase-bell.js";
import { PurchaseIssuer } from "./purchase-issuer.js";
import { PurchaseRefusal } from "./purchase-refusal.js";

export interface LateSettlement {
  readonly purchase: Purchase;
  readonly event: LockedEvent;
  readonly selection: Selection;
  readonly at: Date;
}

/**
 * **Le paiement arrivé après que ses places ont été rendues** (`plan-e4.md`,
 * § 5.3) — le cas rare où le prestataire encaisse après avoir confirmé
 * l'annulation. On REPREND les places, aux prix figés des gardes, s'il en
 * reste ; sinon, selon la politique figée sur la sélection :
 *
 * - `overbook` : les places sont reprises sans condition de jauge, les billets
 *   naissent, la commande note le dépassement et la cloche sonne ;
 * - `refund` : la commande passe « payée sans billets » et rend `refused`.
 *
 * Places reprises, l'utilisation du code l'est aussi, même au-delà de son
 * maximum (`plan-e4.md`, § 5.6) : le dépassement est compté (`overused`).
 * Sans place, elle reste rendue. Les billets impriment le prix payé.
 *
 * Une commande qui tenait un billet en revente ne reprend jamais rien, même en
 * `overbook` (`plan-e6.md`, § 6.4) : rendu à la vente, il a pu partir ou être repris.
 */
@Injectable()
export class LatePayment {
  constructor(
    private readonly paid: PaidSeats,
    private readonly issuer: PurchaseIssuer,
    private readonly refusal: PurchaseRefusal,
    private readonly purchases: PurchaseRepository,
    private readonly selections: SelectionRepository,
    private readonly bell: PurchaseBell,
  ) {}

  async settle(late: LateSettlement): Promise<SubjectPaidOutcome> {
    const { purchase, event, selection, at } = late;
    const snapshot = purchase.snapshot();
    const { promo } = selection.snapshot();
    const paidHolds = holdsAtPaidPrice(paidHoldsOf(selection.snapshot()), promo);
    if (paidHolds.some(isResale)) {
      return this.refusal.refuse({ ...late, reason: "resale_gone" });
    }
    const prepared = await this.issuer.prepare(snapshot, paidHolds, at);
    if (prepared === null) {
      return this.refusal.refuse({ ...late, reason: "session_removed" });
    }
    const claims = claimsOfHolds(snapshot, prepared.holds, prepared.sessions);
    let fulfilment: PurchaseFulfilment = "fulfilled";
    if (!(await this.paid.retake(claims))) {
      if (selection.snapshot().latePaymentPolicy !== "overbook") {
        return this.refusal.refuse({ ...late, reason: "no_seat" });
      }
      await this.paid.takeBeyondCapacity(claims);
      fulfilment = "overbooked";
    }
    await this.issuer.recordSold(snapshot, prepared);
    if (selection.retakePromo()) {
      await this.selections.save(selection);
    }
    await this.issuer.issue(snapshot, prepared);
    purchase.settle(at, fulfilment);
    await this.purchases.save(purchase);
    if (fulfilment === "overbooked") {
      await this.bell.overbooked(purchase.snapshot(), event);
    }
    return "applied";
  }
}
