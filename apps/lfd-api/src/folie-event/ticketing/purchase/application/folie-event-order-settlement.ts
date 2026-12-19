import { Injectable } from "@nestjs/common";

import {
  type CardSubject,
  type SubjectClaim,
  type SubjectDescription,
  type SubjectPaidOutcome,
  type SubjectPaymentRole,
  type SubjectReference,
  SubjectSettlement,
} from "../../../../payment/channels/subjects/index.js";
import { PurchaseReader } from "../domain/ports/purchase.reader.js";
import { PurchaseNotFoundError } from "../domain/purchase-errors.js";
import type { PurchaseSnapshot } from "../domain/purchase.js";
import { PurchaseFulfilment } from "./purchase-fulfilment.js";
import { PurchaseFunnel } from "./purchase-funnel.js";
import { PurchaseLocks } from "./purchase-locks.js";
import { FOLIE_EVENT_ORDER_SUBJECT_TYPE } from "./purchase-subject.js";

/**
 * **La commande Folie Event, sujet du bloc `payment`** (`plan-e4.md`, § 5.3 et
 * § 7) — l'implémentation `folie_event_order` du canal retour, reliée par
 * `appBootstrap/card-payment-feed.module.ts`. Chaque méthode qui écrit tourne
 * dans la transaction de `payment`, sous le verrou de la commande, pris après
 * l'événement en partage ({@link PurchaseLocks}).
 *
 * - **Payée** : {@link PurchaseFulfilment}.
 * - **Refusée par la banque** : rien ne bouge, les gardes restent en cours de
 *   paiement sur la même intention, jusqu'à son échéance : on réessaie dessus.
 *   Le parcours d'achat compte le refus ({@link PurchaseFunnel}).
 * - **Un remboursement** : `payment` garde ses lignes ; aucun geste métier
 *   avant E5, où le remboursement se décide.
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

  onRefundOutcome(): Promise<void> {
    return Promise.resolve();
  }

  /** Payée sans place à donner : la vente n'a pas eu lieu, l'argent est à rendre. */
  async isCancelled(subject: CardSubject): Promise<boolean> {
    return (await this.loaded(subject)).state === "paid_unfulfilled";
  }

  async describe(subject: CardSubject): Promise<SubjectDescription> {
    const purchase = await this.loaded(subject);
    return {
      label: `Folie Event · commande ${purchase.id}`,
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
