import { Injectable } from "@nestjs/common";

import {
  type CardSubject,
  type SubjectClaim,
  type SubjectDescription,
  type SubjectPaidOutcome,
  type SubjectPaymentRole,
  type SubjectReference,
  type SubjectRefundOutcome,
  SubjectSettlement,
} from "../../../../payment/channels/subjects/index.js";
import { OrderRefundOutcomes } from "../../refunds/application/order-refund-outcomes.js";
import { WholePurchaseRefunds } from "../../refunds/domain/ports/whole-purchase-refunds.reader.js";
import { PurchaseReader } from "../domain/ports/purchase.reader.js";
import { PurchaseRepository } from "../domain/ports/purchase.repository.js";
import { PurchaseNotFoundError } from "../domain/purchase-errors.js";
import type { PurchaseSnapshot } from "../domain/purchase.js";
import { PurchaseFulfilment } from "./purchase-fulfilment.js";
import { PurchaseFunnel } from "./purchase-funnel.js";
import { PurchaseLocks } from "./purchase-locks.js";
import { FOLIE_EVENT_ORDER_SUBJECT_TYPE } from "./purchase-subject.js";

/**
 * **La commande Folie Event, sujet du bloc `payment`** (`plan-e4.md`, § 5.3 et
 * § 7) — l'implémentation `folie_event_order` du canal retour, reliée par
 * `appBootstrap/wiring/payment/card-payment-feed.module.ts`. Chaque méthode qui écrit tourne
 * dans la transaction de `payment`, sous le verrou de la commande, pris après
 * l'événement en partage ({@link PurchaseLocks}).
 *
 * - **Payée** : {@link PurchaseFulfilment}.
 * - **Refusée par la banque** : rien ne bouge, les gardes restent en cours de
 *   paiement sur la même intention, jusqu'à son échéance : on réessaie dessus.
 *   Le parcours d'achat compte le refus ({@link PurchaseFunnel}).
 * - **Un remboursement** : sa position (encaissé, remboursé) se recopie dans
 *   la projection de la commande ({@link OrderRefundOutcomes}) ; tout
 *   l'encaissé rendu, la commande passe `refunded`.
 * - **Annulée** : payée sans place à donner, ou remboursée en entier par une
 *   décision de l'équipe (`plan-e5.md`, § 6.1). Un remboursement partiel
 *   n'annule pas la commande : ses autres billets restent payés.
 * - **`claim` / `referencesSince`** : toute commande naît avant son paiement,
 *   qui naît par `attach`, avec sa ligne ; aucune intention d'avant le bloc à
 *   rapprocher. Le rattrapage d'un webhook perdu passe par le balayage des
 *   paiements en attente, qui lit les lignes de `payment`, pas ces références
 *   (`sweep-pending-card-payments.handler.ts`, vérifié le 2026-12-19).
 */
@Injectable()
export class FolieEventOrderSettlement extends SubjectSettlement {
  readonly subjectType = FOLIE_EVENT_ORDER_SUBJECT_TYPE;

  constructor(
    private readonly locks: PurchaseLocks,
    private readonly fulfilment: PurchaseFulfilment,
    private readonly purchases: PurchaseReader,
    private readonly funnel: PurchaseFunnel,
    private readonly refundOutcomes: OrderRefundOutcomes,
    private readonly wholeRefunds: WholePurchaseRefunds,
    private readonly purchaseRepository: PurchaseRepository,
  ) {
    super();
  }

  async lockSubject(subject: CardSubject): Promise<void> {
    await this.locks.lock(subject.id);
  }

  onPaid(
    subject: CardSubject,
    _paymentId: string,
    _amountCents: number,
    role: SubjectPaymentRole,
  ): Promise<SubjectPaidOutcome> {
    return this.fulfilment.onPaid(subject.id, role);
  }

  /** Rien ne bouge : on réessaie sur la même intention. Le parcours compte le refus. */
  onPaymentFailed(subject: CardSubject): Promise<void> {
    return this.funnel.failed(subject.id);
  }

  /** La position recopiée ; tout l'encaissé rendu, la commande passe `refunded`. */
  async onRefundOutcome(subject: CardSubject, outcome: SubjectRefundOutcome): Promise<void> {
    const { purchase } = await this.locks.lock(subject.id);
    const { id, legalEntityId } = purchase.snapshot();
    const { chargedCents, refundedCents } = outcome.position;
    const complete = await this.refundOutcomes.record({
      purchaseId: id,
      legalEntityId,
      paidCents: chargedCents,
      refundedCents,
    });
    if (complete && purchase.markRefunded()) {
      await this.purchaseRepository.save(purchase);
    }
  }

  /** Payée sans place à donner, ou remboursée en entier par décision : l'argent est à rendre. */
  async isCancelled(subject: CardSubject): Promise<boolean> {
    if ((await this.loaded(subject)).state === "paid_unfulfilled") {
      return true;
    }
    return this.wholeRefunds.isWholePurchaseRefunded(subject.id);
  }

  async describe(subject: CardSubject): Promise<SubjectDescription> {
    const purchase = await this.loaded(subject);
    return {
      label: `Folie Events · commande ${purchase.id}`,
      link: `/folie-event/evenements/${purchase.eventId}`,
      metadata: { app: "folie_event", kind: "tickets" },
    };
  }

  claim(): Promise<SubjectClaim | null> {
    return Promise.resolve(null);
  }

  referencesSince(): Promise<readonly SubjectReference[]> {
    return Promise.resolve([]);
  }

  /** @throws {PurchaseNotFoundError} aucune commande sous cet identifiant. */
  private async loaded(subject: CardSubject): Promise<PurchaseSnapshot> {
    const purchase = await this.purchases.byId(subject.id);
    if (purchase === null) {
      throw new PurchaseNotFoundError();
    }
    return purchase;
  }
}
