import { Injectable } from "@nestjs/common";

import type { SubjectPaidOutcome } from "../../../../payment/channels/subjects/index.js";
import type { LockedEvent } from "../../../programme/channels/index.js";
import { SeatStock } from "../../seats/domain/ports/seat-stock.js";
import { SelectionRepository } from "../../selection/domain/ports/selection.repository.js";
import { seatReturnsOfHolds } from "../../selection/domain/released-seats.js";
import type { Selection } from "../../selection/domain/selection.js";
import { PurchaseRepository } from "../domain/ports/purchase.repository.js";
import type { Purchase } from "../domain/purchase.js";
import { PurchaseBell, type UnfulfilledReason } from "./purchase-bell.js";

/** Une commande encaissée, sous ses verrous, et la raison de n'en rien donner. */
export interface RefusedPayment {
  readonly purchase: Purchase;
  readonly event: LockedEvent;
  readonly selection: Selection;
  readonly at: Date;
  readonly reason: UnfulfilledReason;
}

/**
 * **Payée, sans billets** (`plan-e4.md`, § 5.3 et § 3, question 7) : la
 * commande passe `paid_unfulfilled` et rend `refused` à `payment`, qui passe sa
 * ligne payée et publie le fait avec `refused: true`. Les gardes encore en
 * cours de paiement rendent leurs places — plus aucun argent n'est à attendre
 * pour elles. La cloche sonne, le fait s'inscrit au journal ; le remboursement
 * se fait à la main jusqu'à E5.
 */
@Injectable()
export class PurchaseRefusal {
  constructor(
    private readonly stock: SeatStock,
    private readonly selections: SelectionRepository,
    private readonly purchases: PurchaseRepository,
    private readonly bell: PurchaseBell,
  ) {}

  async refuse({
    purchase,
    event,
    selection,
    at,
    reason,
  }: RefusedPayment): Promise<SubjectPaidOutcome> {
    const released = selection.abandonPayment(at);
    if (released !== null) {
      const { legalEntityId } = selection.snapshot();
      for (const seats of seatReturnsOfHolds(legalEntityId, released)) {
        await this.stock.giveBack(seats);
      }
      await this.selections.save(selection);
    }
    purchase.settle(at, "unfulfilled");
    await this.purchases.save(purchase);
    await this.bell.unfulfilled(purchase.snapshot(), event, reason);
    return "refused";
  }
}
