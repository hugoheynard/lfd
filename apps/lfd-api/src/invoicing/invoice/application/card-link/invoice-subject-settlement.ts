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
import { DurablePublisher } from "../../../../platform/outbox/durable-publisher.js";
import { Clock } from "../../../../platform/time/clock.js";
import { InvoiceCardSettlement } from "../../domain/entities/invoice-card-settlement.js";
import { INVOICE_PAYMENT_SUBJECT } from "../../domain/entities/invoice.types.js";
import { InvoiceNotFoundError } from "../../domain/errors/invoice-not-found.error.js";
import { InvoiceSettledByCardFact } from "../../domain/events/invoice-settled-by-card.fact.js";
import { InvoiceCardSettlementRepository } from "../../domain/ports/invoice-card-settlement.repository.js";
import { InvoiceLock } from "../../domain/ports/invoice-lock.js";
import { InvoiceCardBell, invoiceScreenOf } from "./invoice-card-bell.js";
import { InvoiceCardReading, type InvoiceCardPosition } from "./invoice-card-reading.js";
import { InvoiceCardRefundOutcomes } from "./invoice-card-refund-outcomes.js";

/**
 * **La facture, sujet du bloc `payment`** (plan
 * `plan-facture-payee-par-lien.md`, § 4.2, § 9.1 B3–B4) — l'implémentation
 * `invoice` du canal retour, reliée par `appBootstrap/wiring/payment/card-payment-feed.module.ts`.
 * Chaque méthode qui écrit tourne dans la transaction de `payment`, sous le
 * verrou de la ligne `invoice` — le même que prend l'avoir d'une facture.
 *
 * - **Payée** : jamais refusée — l'argent est encaissé. Le règlement range le
 *   montant réellement encaissé et publie `invoice.settled_by_card` ; un écart
 *   avec le reste dû (un avoir posé entre l'ouverture de la page et le
 *   paiement) sonne la cloche, qui nomme la facture et le montant. Le même
 *   paiement rejoué : `already_applied`. Un second paiement sur une facture
 *   déjà réglée n'a pas de ligne (une facture, un règlement) : il est tout
 *   entier un trop-perçu, et sonne.
 * - **Refusée par la banque** : rien, la page reste ouverte.
 * - **Remboursée** : le remboursé s'inscrit, la cloche sonne ; la facture
 *   reste réglée — un remboursement de facture se constate par un avoir.
 * - **Annulée** : les avoirs ont tout crédité.
 * - **`claim` / `referencesSince`** : tout paiement d'une facture naît de sa
 *   page ; aucune intention d'avant le bloc à rapprocher.
 */
@Injectable()
export class InvoiceSubjectSettlement extends SubjectSettlement {
  readonly subjectType = INVOICE_PAYMENT_SUBJECT;

  constructor(
    private readonly lock: InvoiceLock,
    private readonly reading: InvoiceCardReading,
    private readonly settlements: InvoiceCardSettlementRepository,
    private readonly refunds: InvoiceCardRefundOutcomes,
    private readonly bell: InvoiceCardBell,
    private readonly durable: DurablePublisher,
    private readonly clock: Clock,
  ) {
    super();
  }

  /**
   * Le `FOR UPDATE` de sa ligne `invoice`.
   * @throws {InvoiceNotFoundError} aucune pièce sous cet identifiant.
   */
  async lockSubject(subject: CardSubject): Promise<void> {
    if (!(await this.lock.lock(subject.id))) {
      throw new InvoiceNotFoundError(subject.id);
    }
  }

  async onPaid(
    subject: CardSubject,
    paymentId: string,
    amountCents: number,
    // Un premier paiement comme un complément : la facture n'a qu'un
    // règlement, et la ligne existante décide.
    _role: SubjectPaymentRole,
  ): Promise<SubjectPaidOutcome> {
    await this.lockSubject(subject);
    const position = await this.reading.positionOf(subject.id);
    const { invoice, settlement } = position;
    if (settlement?.isSettledBy(paymentId) === true) {
      return "already_applied";
    }
    if (settlement !== null) {
      await this.bell.overpaid(invoice, paymentId, amountCents);
      return "applied";
    }
    await this.settle(position, paymentId, amountCents);
    return "applied";
  }

  /** Rien : la facture reste à payer, la page reste ouverte. */
  onPaymentFailed(): Promise<void> {
    return Promise.resolve();
  }

  async onRefundOutcome(subject: CardSubject, outcome: SubjectRefundOutcome): Promise<void> {
    await this.lockSubject(subject);
    const { invoice, settlement } = await this.reading.positionOf(subject.id);
    await this.refunds.apply(invoice, settlement, outcome);
  }

  /** Vrai si et seulement si les avoirs ont crédité tout ce qu'elle devait. */
  async isCancelled(subject: CardSubject): Promise<boolean> {
    return (await this.reading.positionOf(subject.id)).due.beforeCardCents === 0;
  }

  async describe(subject: CardSubject): Promise<SubjectDescription> {
    const state = (await this.reading.positionOf(subject.id)).invoice.toState();
    return {
      label: `Facture ${state.number} — ${state.buyer.name}`,
      link: invoiceScreenOf(state.id),
      metadata: { invoice_number: state.number, app: state.issuingApplication },
    };
  }

  claim(): Promise<SubjectClaim | null> {
    return Promise.resolve(null);
  }

  referencesSince(): Promise<readonly SubjectReference[]> {
    return Promise.resolve([]);
  }

  /** Range l'encaissé, dit l'écart, publie le fait — dans la transaction de `payment`. */
  private async settle(
    position: InvoiceCardPosition,
    paymentId: string,
    amountCents: number,
  ): Promise<void> {
    const { invoice, due } = position;
    const settlement = InvoiceCardSettlement.record({
      invoiceId: invoice.id,
      cardPaymentId: paymentId,
      amountCents,
      settledAt: this.clock.now(),
    });
    await this.settlements.save(settlement);
    const verdict = settlement.verdictAgainst(due.beforeCardCents);
    if (verdict.kind === "overpaid") {
      await this.bell.overpaid(invoice, paymentId, verdict.excessCents);
    } else if (verdict.kind === "underpaid") {
      await this.bell.underpaid(invoice, paymentId, verdict.shortCents);
    }
    await this.durable.publish(
      new InvoiceSettledByCardFact(invoice.id, paymentId, amountCents).durableFact(),
    );
  }
}
