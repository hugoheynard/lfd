import type { CustomerCancellationStage, ObservedCancellationCause } from "@lfd/contracts";
import { Injectable, Logger } from "@nestjs/common";

import { CommerceOrderCancelledFact } from "../../../../../delivery/channels/commerce/index.js";
import { ShipmentHandoverReader } from "../../../../../handover/channels/commerce/index.js";
import { FIRST_SHIPMENT_RANK } from "../../../../../production/channels/commerce/index.js";
import { UnitOfWork } from "../../../../../platform/database/unit-of-work.js";
import { DurablePublisher } from "../../../../../platform/outbox/durable-publisher.js";
import { BusinessError, DomainError } from "../../../../../platform/shared/errors/app-error.js";
import { Clock } from "../../../../../platform/time/clock.js";
import type { CardPaymentCancellation } from "../../../../../payment/channels/requests/index.js";
import {
  OrderCancellationNotRecordedError,
  OrderCancellationPaymentInProgressError,
  OrderCancellationProviderUnavailableError,
  OrderNotCancellableError,
} from "../../domain/errors/order-cancellation-errors.js";
import { OrderNotFoundError } from "../../../domain/errors/order-errors.js";
import {
  OrderCancelledEvent,
  type CancelledOrderVoucher,
} from "../../domain/events/order-cancelled.event.js";
import {
  CancellationSubjectReader,
  type CancellationSubject,
} from "../../domain/ports/cancellation-subject.reader.js";
import { LoyaltyVoucherRedemption } from "../../../domain/ports/loyalty-voucher-redemption.js";
import { OrderCancellationRepository } from "../../domain/ports/order-cancellation.repository.js";
import { AccountOrderEngagement } from "../../../domain/ports/account-order-engagement.js";
import { DeliveryNoteFollowing } from "../../../domain/ports/delivery-note-following.js";
import { customerUserOf, staffSheetOf } from "../../domain/services/cancellation-actor.js";
import {
  OBSERVED,
  stageOfAllowance,
  type CancellationAllowance,
} from "../../domain/services/cancellation-allowance.js";
import type { CancellableRegime } from "../../domain/services/order-cancellation.js";
import { CancellationAllowanceGate } from "./cancellation-allowance-gate.js";
import { recordOf, type CancellationIntent } from "./cancellation-intent.js";
import type { ObservedCancellation } from "./observed-cancellation-steps.js";
import { CancellationRule } from "./cancellation-rule.js";
import { CancellationRefundRequester } from "./cancellation-refund-requester.js";
import { CardIncreaseCancellation } from "./card-increase-cancellation.js";
import { OrderCardCancellation } from "../../../domain/ports/order-card-payments.js";
import { OrderWorkshopWithdrawal } from "../../../application/services/order-workshop-withdrawal.js";
import { VoucherRestitutionRefusal } from "../../../application/services/voucher-restitution-refusal.js";
import { BackorderAbandonment } from "../../../backorder/application/backorder-abandonment.js";

/**
 * **Le noyau de l'annulation d'une commande** (doc
 * `documentation/commandes/annulation/annulation-par-le-staff.md`, C3.3 à
 * C3.7 ; `annulation-par-le-client.md`, C6.6). L'équipe (`CancelOrderHandler`)
 * et le client (`CancelOrderByCustomerHandler`, invité compris) l'appellent,
 * jamais l'un l'autre par le bus ; le client entre avec moins de droits, son
 * mur et ses refus appliqués AVANT. L'annulation constatée y entre par
 * {@link cancelObserved}.
 *
 * ## L'ordre des gestes
 *
 * 1. La règle (`cancellationOf`), sans verrou : un refus ici n'a rien touché.
 * 2. Carte non payée avec une intention : la FERMER chez Stripe, hors
 *    transaction (décision 7 : toutes les clientèles). Pas d'appel réseau sous
 *    un verrou, et jamais une annulée encore payable.
 * 3. La transaction : ligne `orders` verrouillée et relue, ateliers retirés
 *    ({@link OrderWorkshopWithdrawal}), écriture conditionnée, puis — si et
 *    seulement si elle a franchi — la ligne d'encaissement fermée (au compte),
 *    le BL annulé, le bon restitué, le reliquat abandonné, la demande de
 *    remboursement persistée (payée par carte, exécutée après validation) et
 *    les faits durables.
 *
 * Après une fermeture Stripe, la transaction qui échoue est rejouée UNE fois
 * (la relecture sous `FOR UPDATE` rend le rejeu sûr), puis
 * {@link OrderCancellationNotRecordedError}. Un REFUS ne se rejoue pas.
 *
 * Le bon qui refuse (`blocked`) annule toute la transaction, ateliers compris.
 * Ordre des verrous (`verrous-de-l-annulation.md`) : ligne(s) `orders` →
 * journée → feuille → bac → réserve triée par SKU → BL → bon → reliquat →
 * remboursement.
 *
 * Aucun mur client, aucun réglage : c'est l'affaire de l'appelant.
 */
@Injectable()
export class OrderCancellation {
  private readonly logger = new Logger(OrderCancellation.name);

  constructor(
    private readonly subjects: CancellationSubjectReader,
    private readonly cancellations: OrderCancellationRepository,
    private readonly cards: OrderCardCancellation,
    private readonly workshops: OrderWorkshopWithdrawal,
    private readonly vouchers: LoyaltyVoucherRedemption,
    private readonly refusals: VoucherRestitutionRefusal,
    private readonly rule: CancellationRule,
    private readonly allowances: CancellationAllowanceGate,
    private readonly engagements: AccountOrderEngagement,
    private readonly refunds: CancellationRefundRequester,
    private readonly durable: DurablePublisher,
    private readonly deliveryNotes: DeliveryNoteFollowing,
    private readonly unitOfWork: UnitOfWork,
    private readonly clock: Clock,
    private readonly handovers: ShipmentHandoverReader,
    private readonly increases: CardIncreaseCancellation,
    private readonly backorders: BackorderAbandonment,
  ) {}

  /**
   * Annule, ou refuse sans rien toucher.
   *
   * @throws {OrderNotFoundError} commande inconnue.
   * @throws {OrderNotCancellableError} la règle refuse (avant ou sous verrou).
   * @throws {OrderCancellationPaymentInProgressError} Stripe dit `processing`.
   * @throws {OrderCancellationProviderUnavailableError} Stripe injoignable.
   * @throws {OrderCancellationNotRecordedError} Stripe fermé, écriture ratée deux fois.
   */
  async cancel(orderId: string, intent: CancellationIntent): Promise<void> {
    const subject = await this.subjects.find(orderId);
    if (subject === null) {
      throw new OrderNotFoundError(orderId);
    }
    // Plan A1 (C7 § 4) : l'autorisation, calculée UNE fois pour tout acteur ;
    // la relecture sous verrou applique la même.
    const allowance = await this.allowances.of(subject);
    // La règle, sans verrou : un refus ici n'a rien touché.
    const regime = await this.rule.regimeOf(subject, allowance);
    const intentClosed = await this.closeIntent(subject, regime);
    await this.recordOnce(orderId, intent, allowance, intentClosed, null);
  }

  /**
   * **L'annulation constatée** (`plan-pointage-avant-facture.md`, § 30 S1) :
   * le même chemin, sous l'autorisation `observed` posée ici — jamais par la
   * porte des réglages —, avec la cause écrite et les étapes du geste
   * constaté aux places que le noyau leur ouvre (`ObservedCancellationSteps`).
   *
   * @throws les refus de {@link cancel}, et ceux des étapes.
   */
  async cancelObserved(
    orderId: string,
    intent: CancellationIntent,
    observed: ObservedCancellation,
  ): Promise<void> {
    const subject = await this.subjects.find(orderId);
    if (subject === null) {
      throw new OrderNotFoundError(orderId);
    }
    const regime = await this.rule.regimeOf(subject, OBSERVED);
    // Avant Stripe : une commande changée ne ferme pas une carte pour rien (§ 30 B2).
    await observed.steps.beforeIntent(subject, regime);
    const intentClosed = await this.closeIntent(subject, regime);
    await this.recordOnce(orderId, intent, OBSERVED, intentClosed, observed);
  }

  /**
   * Ferme l'intention d'une carte non payée. Rend `true` si Stripe a été
   * appelé et confirme qu'elle est morte ; `false` sans appel (total nul, ou
   * carte sans intention : la transaction écrit directement).
   */
  private async closeIntent(
    subject: CancellationSubject,
    regime: CancellableRegime,
  ): Promise<boolean> {
    if (regime !== "due" || subject.stripePaymentIntentId === null) {
      return false;
    }
    const outcome = await this.cards.cancelFirst(subject.orderId);
    this.ensureIntentDead(outcome, subject);
    return true;
  }

  /** Les cinq issues de `cancelFirst` : deux laissent écrire, trois refusent sans rien toucher. */
  private ensureIntentDead(outcome: CardPaymentCancellation, subject: CancellationSubject): void {
    switch (outcome.kind) {
      case "cancelled":
      case "already_cancelled":
        return;
      case "already_paid":
        // La carte a abouti pendant le clic : l'annulation proposera le
        // remboursement une fois la commande rechargée (C4.6).
        throw new OrderNotCancellableError(subject.orderId, { kind: "paid_just_now" });
      case "in_progress":
        throw new OrderCancellationPaymentInProgressError(subject.orderId);
      case "unavailable":
        this.logger.warn(`Annulation non écrite (commande ${subject.orderId}) : ${outcome.reason}`);
        throw new OrderCancellationProviderUnavailableError(subject.orderId);
    }
  }

  /** La transaction, rejouée une fois si Stripe a déjà fermé l'intention (C3.4 ter). */
  private async recordOnce(
    orderId: string,
    intent: CancellationIntent,
    allowance: CancellationAllowance,
    intentClosed: boolean,
    observed: ObservedCancellation | null,
  ): Promise<void> {
    const attempt = { allowance, intentClosed, observed };
    try {
      await this.record(orderId, intent, attempt);
    } catch (first) {
      if (!intentClosed || isRefusal(first)) {
        throw first;
      }
      this.logger.warn(`Annulation rejouée après fermeture Stripe (commande ${orderId})`);
      try {
        await this.record(orderId, intent, attempt);
      } catch (second) {
        if (isRefusal(second)) {
          throw second;
        }
        throw new OrderCancellationNotRecordedError(orderId, second);
      }
    }
  }

  private async record(
    orderId: string,
    intent: CancellationIntent,
    { allowance, intentClosed, observed }: RecordAttempt,
  ): Promise<void> {
    await this.unitOfWork.run(async () => {
      await observed?.steps.lockFirst();
      const locked = await this.cancellations.lock(orderId);
      if (locked === null) {
        throw new OrderNotFoundError(orderId);
      }
      const regime = await this.rule.regimeOf(locked, allowance);
      await observed?.steps.underLock(locked, regime, intentClosed);
      await this.ensureNotHandedOver(locked.orderId);
      const afterInscription = await this.workshops.withdraw(locked, allowance, intent.actor);
      const now = this.clock.now();
      const written = await this.cancellations.cancel(
        locked.orderId,
        recordOf(intent, now, observed),
        allowance,
      );
      if (!written) {
        // Sous le verrou, la règle venait de laisser passer : ne pas franchir
        // veut dire un état que le `where` refuse. On le relit pour le nommer,
        // et le refus annule tout, retrait au fournil et au colisage compris
        // (plan A1, § 1 point 5 : `state_changed` si rien ne le nomme mieux).
        const again = (await this.cancellations.lock(locked.orderId)) ?? locked;
        await this.rule.regimeOf(again, allowance);
        throw new OrderNotCancellableError(locked.orderId, { kind: "state_changed" });
      }
      await this.afterCancelled(locked, intent, regime, now, {
        afterInscription,
        stageApplied: stageOfAllowance(allowance),
        observedCause: observed?.cause ?? null,
        notifyCustomer: observed?.notifyCustomer ?? true,
      });
      await observed?.steps.sealWithin();
    });
  }

  /**
   * **Retirée pendant le clic** (C3.6, 2026-10-25). Le comptoir prend la même
   * ligne `orders` avant d'attester : sous ce verrou, une attestation validée
   * se voit ici, alors que le statut `fulfilled` n'arrive au commerce que par
   * le fait durable, plus tard. Régression : les deux gestes passaient.
   *
   * **Tout envoi compte** (plan E7 reliquat, L4c) : un reliquat retiré avant
   * son rang 1 est un sac parti. Régression : seule l'attestation du rang 1
   * était lue, et la commande s'annulait sous un reste déjà remis. Le refus
   * nomme ce qui est parti : la commande (rang 1), ou son reste (L5a).
   */
  private async ensureNotHandedOver(orderId: string): Promise<void> {
    const ranks = await this.handovers.handedOverRanks(orderId);
    if (ranks.length === 0) {
      return;
    }
    const kind = ranks.includes(FIRST_SHIPMENT_RANK) ? "fulfilled" : "remainder_handed_over";
    throw new OrderNotCancellableError(orderId, { kind });
  }

  /** Le bon restitué et le fait durable — seulement quand l'écriture a franchi. */
  private async afterCancelled(
    locked: CancellationSubject,
    intent: CancellationIntent,
    regime: CancellableRegime,
    now: Date,
    workshop: WorkshopOutcome,
  ): Promise<void> {
    const staffSheet = staffSheetOf(intent.actor);
    if (regime === "account") {
      // Sous le verrou de la ligne `orders`, l'engagement relu était `free` :
      // la ligne d'encaissement est ouverte, on la ferme (C5.4).
      await this.engagements.closeForCancellation(locked.orderId, locked.totalCents, now);
    }
    // Plan E1 : une commande rendue au client par une réouverture porte un BL
    // prévu ; il s'annule avec elle, dans cette transaction.
    await this.deliveryNotes.voidLiveFor(locked.orderId, now);
    const voucher = await this.restitute(locked, now);
    // Plan S2, R9 : le projet de hausse vivant sort avant que l'annulation rende tout.
    await this.increases.settleOnCancellation({
      orderId: locked.orderId,
      orderNumber: locked.orderNumber,
    });
    // Le reliquat OUVERT de l'origine est abandonné avec elle ; un reliquat
    // transformé n'est pas touché (`documentation/commandes/reliquat/reliquat.md`, § 6.5).
    await this.backorders.abandonOnOriginCancelled(
      { orderId: locked.orderId, orderNumber: locked.orderNumber },
      staffSheet,
    );
    // Lot C4 : APRÈS le bon — un bon qui refuse annule tout, demande comprise.
    const refund =
      regime === "paid" ? await this.refunds.requestFor(locked.orderId, staffSheet) : null;
    await this.durable.publish(
      new OrderCancelledEvent(
        locked.orderId,
        locked.orderNumber,
        locked.placedByUserId,
        staffSheet,
        intent.reasonText,
        regime,
        voucher,
        refund,
        intent.actor.kind,
        customerUserOf(intent.actor),
        intent.reasonCode,
        intent.policy,
        intent.fromPrincipal ?? null,
        workshop.afterInscription,
        workshop.stageApplied,
        workshop.observedCause,
        workshop.notifyCustomer,
      ).durableFact(),
    );
    // La livraison sort la commande de son transfert prévu (lot T2) : même transaction.
    await this.durable.publish(new CommerceOrderCancelledFact(locked.orderId).durableFact());
  }

  /**
   * Le bon de la commande, rendu ou refondu (C3b.5). `already` ne dit rien au
   * fait — il n'a rien fait ; `blocked` refuse, et le refus annule tout.
   */
  private async restitute(
    locked: CancellationSubject,
    now: Date,
  ): Promise<CancelledOrderVoucher | null> {
    if (locked.loyaltyVoucherId === null) {
      return null;
    }
    const restitution = await this.vouchers.reinstate(
      locked.loyaltyVoucherId,
      { id: locked.orderId, number: locked.orderNumber },
      now,
    );
    switch (restitution.kind) {
      case "already":
        return null;
      case "blocked":
        throw new OrderNotCancellableError(
          locked.orderId,
          await this.refusals.blockOf(restitution),
        );
      default:
        return {
          outcome: restitution.kind,
          voucherValueCents: restitution.voucherValueCents,
          remainderValueCents: restitution.remainderValueCents,
          expiresAt: restitution.expiresAt,
        };
    }
  }
}

/**
 * Ce que les ateliers ont fait, sous quelle étape (lot A1.3), et — annulation
 * constatée — sa cause et si le client est prévenu : recopié au fait.
 */
interface WorkshopOutcome {
  readonly afterInscription: boolean;
  readonly stageApplied: CustomerCancellationStage;
  readonly observedCause: ObservedCancellationCause | null;
  readonly notifyCustomer: boolean;
}

/** Une tentative de la transaction : l'autorisation, Stripe déjà fermé, et le geste constaté. */
interface RecordAttempt {
  readonly allowance: CancellationAllowance;
  readonly intentClosed: boolean;
  readonly observed: ObservedCancellation | null;
}

/** Un refus dit la même chose au second essai : on ne le rejoue pas. */
function isRefusal(error: unknown): boolean {
  return error instanceof DomainError || error instanceof BusinessError;
}
