import { Injectable } from "@nestjs/common";

import type { SubjectPaidOutcome } from "../../../../payment/channels/subjects/index.js";
import type { LockedEvent } from "../../../programme/channels/index.js";
import { PaidSeats } from "../../seats/domain/ports/paid-seats.js";
import { paidHoldsOf } from "../../selection/domain/paid-holds.js";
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
 */
@Injectable()
export class LatePayment {
  constructor(
    private readonly paid: PaidSeats,
    private readonly issuer: PurchaseIssuer,
    private readonly refusal: PurchaseRefusal,
    private readonly purchases: PurchaseRepository,
    private readonly bell: PurchaseBell,
  ) {}

  async settle(late: LateSettlement): Promise<SubjectPaidOutcome> {
    const { purchase, event, selection, at } = late;
    const snapshot = purchase.snapshot();
    const prepared = await this.issuer.prepare(snapshot, paidHoldsOf(selection.snapshot()), at);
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
    await this.issuer.issue(prepared);
    purchase.settle(at, fulfilment);
    await this.purchases.save(purchase);
    if (fulfilment === "overbooked") {
      await this.bell.overbooked(purchase.snapshot(), event);
    }
    return "applied";
  }
}
