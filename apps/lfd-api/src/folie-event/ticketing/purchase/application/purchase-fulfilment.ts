import { Injectable } from "@nestjs/common";

import type {
  SubjectPaidOutcome,
  SubjectPaymentRole,
} from "../../../../payment/channels/subjects/index.js";
import { Clock } from "../../../../platform/time/clock.js";
import { ResoldTickets } from "../../resale/application/resold-tickets.js";
import { SelectionRepository } from "../../selection/domain/ports/selection.repository.js";
import { holdsAtPaidPrice } from "../../selection/domain/promo-use.js";
import type { Selection } from "../../selection/domain/selection.js";
import { PurchaseRepository } from "../domain/ports/purchase.repository.js";
import { PurchaseNotFoundError } from "../domain/purchase-errors.js";
import type { Purchase } from "../domain/purchase.js";
import { LatePayment } from "./late-payment.js";
import { PurchaseIssuer } from "./purchase-issuer.js";
import { PurchaseFunnel } from "./purchase-funnel.js";
import { PurchaseLocks } from "./purchase-locks.js";
import { PurchasePaidFacts } from "./purchase-paid-fact.js";
import { PurchaseRefusal } from "./purchase-refusal.js";

/**
 * **La commande est encaissée** (`plan-e4.md`, § 5.3) — `onPaid`, dans la
 * transaction de `payment`, dans l'ordre unique des verrous (`plan-e5.md`,
 * § 6.0) : l'événement en partage, la commande, la sélection, la jauge, les
 * gardes, les billets.
 *
 * - déjà encaissée : `already_applied` — l'émission est idempotente, la
 *   commande porte `paid_at`, posé une fois avec les billets ;
 * - un complément : `refused`, une commande n'a qu'un paiement ;
 * - soirée annulée : `refused`, la commande est à rembourser ;
 * - gardes en cours de paiement : converties avec l'utilisation du code,
 *   billets émis au prix payé (remise comprise) et au taux figés, le rang de
 *   l'échelle monte de ces places ;
 * - un billet en revente qui n'est plus à vendre : `refused` pour toute la
 *   commande, places ordinaires comprises (`plan-e6.md`, § 6.4). Jugé avant
 *   toute écriture ; sinon l'ancien billet rend sa place et n'entre plus ;
 * - gardes déjà rendues : le paiement tardif ({@link LatePayment}).
 *
 * Des billets émis, le fait `folie_event_purchase.paid` part avec eux : la
 * facture se demande après, hors de cette transaction (`plan-e5.md`, § 12.5).
 */
@Injectable()
export class PurchaseFulfilment {
  constructor(
    private readonly locks: PurchaseLocks,
    private readonly selections: SelectionRepository,
    private readonly issuer: PurchaseIssuer,
    private readonly resold: ResoldTickets,
    private readonly late: LatePayment,
    private readonly refusal: PurchaseRefusal,
    private readonly purchases: PurchaseRepository,
    private readonly funnel: PurchaseFunnel,
    private readonly paidFacts: PurchasePaidFacts,
    private readonly clock: Clock,
  ) {}

  /** @throws {PurchaseNotFoundError} aucune commande, ou plus de sélection, sous cet identifiant. */
  async onPaid(purchaseId: string, role: SubjectPaymentRole): Promise<SubjectPaidOutcome> {
    const { purchase, event } = await this.locks.lock(purchaseId);
    if (role !== "first") {
      return "refused";
    }
    if (purchase.isSettled) {
      return "already_applied";
    }
    const selection = await this.selectionOf(purchase);
    const at = this.clock.now();
    if (event.cancelled) {
      return this.refusal.refuse({ purchase, event, selection, at, reason: "event_cancelled" });
    }
    const { holds, promo } = selection.snapshot();
    const paying = holds.filter(({ state }) => state === "paying");
    if (paying.length === 0) {
      const outcome = await this.late.settle({ purchase, event, selection, at });
      if (outcome === "applied") {
        await this.paidFacts.announce(purchase.id);
      }
      return this.funnel.paid(selection.snapshot(), outcome);
    }
    const resold = await this.resold.judge(paying);
    if (resold === null) {
      return this.refusal.refuse({ purchase, event, selection, at, reason: "resale_gone" });
    }
    const prepared = await this.issuer.prepare(
      purchase.snapshot(),
      holdsAtPaidPrice(paying, promo),
      at,
    );
    if (prepared === null) {
      return this.refusal.refuse({ purchase, event, selection, at, reason: "session_removed" });
    }
    await this.resold.leave(resold, purchase.snapshot().legalEntityId, paying);
    await this.issuer.recordSold(purchase.snapshot(), prepared);
    selection.convert();
    await this.selections.save(selection);
    await this.resold.cancel(resold, purchase.id, at);
    await this.issuer.issue(purchase.snapshot(), prepared);
    purchase.settle(at, "fulfilled");
    await this.purchases.save(purchase);
    await this.paidFacts.announce(purchase.id);
    return this.funnel.paid(selection.snapshot(), "applied");
  }

  private async selectionOf(purchase: Purchase): Promise<Selection> {
    const selection = await this.selections.loadForUpdate(purchase.snapshot().selectionId);
    if (selection === null) {
      throw new PurchaseNotFoundError();
    }
    return selection;
  }
}
