import { DirectUnitOfWork } from "../../../../platform/database/__tests__/direct-unit-of-work.js";
import { RecordingPublisher } from "../../../../platform/events/__tests__/recording-publisher.js";
import { FixedIdGenerator } from "../../../../platform/id/fixed-id-generator.js";
import { inMemoryIntents } from "../../../../platform/intent/__tests__/in-memory-gesture-intent.ledger.js";
import { FixedClock } from "../../../../platform/time/fixed-clock.js";
import type { BillableAmounts } from "../../../orders/domain/entities/billable-amounts.js";
import {
  OrderBilling,
  type OrderBillingSnapshot,
} from "../../../orders/domain/entities/order-billing.js";
import type { ShortfallDecisionSubject } from "../../../orders/domain/entities/shortfall-decision.js";
import { OrderOfferedValueRevaluation } from "../../../orders/domain/ports/order-offered-value-revaluation.js";
import type { DeliveryNoteOrderProgress } from "../../../orders/domain/ports/order-progress-for-delivery-note.js";
import type { OrderOfferedValue } from "../../../orders/domain/value-objects/order-offer.js";
import {
  QuotedOrdersReader,
  type QuotedOrder,
} from "../../../orders/domain/ports/quoted-orders.reader.js";
import { ShortfallDecisionSubjectReader } from "../../../orders/domain/ports/shortfall-decision-subject.reader.js";
import type { FrozenOrderAdjustments } from "../../../orders/domain/ports/shortfall-decision.reader.js";
import { DeliveredCorrection } from "../../domain/entities/delivered-correction.js";
import { DeliveryNote } from "../../domain/entities/delivery-note.js";
import { DeliveredCorrectionRepository } from "../../domain/ports/delivered-correction.repository.js";
import {
  DeliveredCorrectionsReader,
  type CorrectedDeparture,
} from "../../domain/ports/delivered-corrections.reader.js";
import { DeliveredCorrectionDesking } from "../services/delivered-correction-desking.js";
import { DeliveredCorrectionJudge } from "../services/delivered-correction-judge.js";
import { DeliveredCorrectionWriting } from "../services/delivered-correction-writing.js";
import { OriginalPriceLock } from "../services/original-price-lock.js";
import type { ApprovedProposalRecord } from "../../../accounting/adjustments/domain/ports/approved-proposals.reader.js";
import type { OrderSupplementLinkRecord } from "../../../orders/supplement/domain/ports/order-supplement-links.reader.js";
import {
  FixedApprovals,
  FixedGestureSupplements,
  FixedSupplementLinks,
} from "../../../orders/supplement/application/__tests__/adjustment-reading-doubles.js";
import type { GestureSupplement } from "../../../orders/supplement/domain/ports/gesture-supplements.reader.js";
import {
  FixedEngagements,
  InMemoryDeliveryNotes,
  InMemoryOrderBillings,
  InMemoryOrderProgress,
  RecordingSettlement,
  billingCloserOf,
} from "./delivery-note-doubles.js";
import {
  FixedBasketDiscounts,
  FixedFrozenAdjustments,
  RecordingNoteDiscounts,
  departureRecorderOf,
} from "./departure-doubles.js";

/**
 * **La scène du livré corrigé** (`le-pointage-et-les-rattrapages.md` et
 * 34) : une commande au compte remise, son bon remis, son solde posé — tout en
 * doubles qui héritent de leur port. Instants et jours comparés entre eux.
 */

export const NOW = new Date(9_000);
export const HANDED_OVER_AT = new Date(3_000);
export const RECEIVED_ON = "2030-01-10";
export const AUTHOR = "fiche-auteur";

/** 10 croissants à 1,00 € HT, 5,5 % ; frais de livraison fixes de 8,00 €. */
export const AMOUNTS: BillableAmounts = {
  subtotalCents: 1_000,
  discountCents: 0,
  voucherDiscountCents: 0,
  deliveryFeeCents: 800,
  lateFeeCents: 0,
  vatCents: 215,
  vatShares: [
    { rate: 5.5, amountCents: 55 },
    { rate: 20, amountCents: 160 },
  ],
  totalCents: 2_015,
};

export const RULES: FrozenOrderAdjustments = {
  discounts: [],
  deliveryFee: { mode: "amount", cents: 800 },
  freeDelivery: null,
  lateFee: null,
  deliveryVatMode: "standard",
  exact: null,
};

export function remittedOrder(
  overrides: Partial<DeliveryNoteOrderProgress> = {},
): DeliveryNoteOrderProgress {
  return {
    orderId: "ord_1",
    orderNumber: "ORD-7",
    lines: [
      {
        sku: "CRO",
        productName: "Croissant",
        unitPriceMillicents: 100_000,
        vatRate: 5.5,
        quantity: 10,
        saleUnit: "piece",
        lineTotalCents: 1_000,
        unitPriceTtcCents: null,
        lineTotalTtcCents: null,
        pickupDiscountEligible: true,
      },
    ],
    status: "fulfilled",
    confirmedAt: new Date(1_000),
    readyAt: new Date(2_000),
    handedOverAt: HANDED_OVER_AT,
    receivedOn: RECEIVED_ON,
    terms: {
      subtotalCents: AMOUNTS.subtotalCents,
      ttcTerms: null,
      discountCents: 0,
      voucherDiscountCents: 0,
      deliveryFeeCents: 800,
      deliveryVatMode: "standard",
      lateFeeCents: 0,
      lateFeeAdjustment: null,
      vatShares: [
        { rate: 5.5, amountCents: 55 },
        { rate: 20, amountCents: 160 },
      ],
      vatCents: AMOUNTS.vatCents,
      totalCents: AMOUNTS.totalCents,
    },
    ...overrides,
  };
}

/** Le sujet de la décision, tel que le juge des termes le lit. */
export class FixedSubjects extends ShortfallDecisionSubjectReader {
  subject: Omit<ShortfallDecisionSubject, "orderId" | "reference" | "rank"> = {
    status: "fulfilled",
    settlementRegime: "account",
    increasePending: false,
    voucherDiscountCents: 0,
    frozenTerms: [
      { amountCents: 0, hasAdjustment: false },
      { amountCents: 800, hasAdjustment: true },
      { amountCents: 0, hasAdjustment: false },
    ],
    decided: false,
  };

  subjectOf(orderId: string, rank: number): Promise<ShortfallDecisionSubject | null> {
    return Promise.resolve({ orderId, reference: "ORD-7", rank, ...this.subject });
  }
}

/** Les devis de période en attente, posés par le test. */
export class FixedQuotes extends QuotedOrdersReader {
  readonly byOrder = new Map<string, QuotedOrder>();

  awaitingQuoteOf(orderId: string): Promise<QuotedOrder | null> {
    return Promise.resolve(this.byOrder.get(orderId) ?? null);
  }
}

/** `delivery_note_correction` en mémoire : une seule vivante par commande, l'UPDATE avant l'INSERT. */
export class MemoryCorrections
  extends DeliveredCorrectionRepository
  implements DeliveredCorrectionsReader
{
  readonly rows = new Map<string, ReturnType<DeliveredCorrection["toState"]>>();

  liveOf(orderId: string): Promise<DeliveredCorrection | null> {
    const row = [...this.rows.values()].find(
      (one) => one.orderId === orderId && one.replacedAt === null,
    );
    return Promise.resolve(row === undefined ? null : DeliveredCorrection.rehydrate(row));
  }

  save(correction: DeliveredCorrection, replaced: DeliveredCorrection | null): Promise<void> {
    if (replaced !== null) {
      this.rows.set(replaced.id, replaced.toState());
    }
    const state = correction.toState();
    const live = [...this.rows.values()].some(
      (one) => one.orderId === state.orderId && one.replacedAt === null,
    );
    if (live) {
      return Promise.reject(new Error("unique delivery_note_correction_live_unique"));
    }
    this.rows.set(state.id, state);
    return Promise.resolve();
  }

  liveDepartingFor(orderIds: readonly string[]): Promise<ReadonlyMap<string, CorrectedDeparture>> {
    return Promise.resolve(
      new Map(
        [...this.rows.values()]
          .filter((row) => orderIds.includes(row.orderId) && row.replacedAt === null)
          .map(({ orderId, departing, gestures }) => [orderId, { departing, gestures }]),
      ),
    );
  }
}

/** Le solde, qui lit « partiel » comme la base : une correction vivante suffit (§ 34, B1). */
export class CorrectionAwareBillings extends InMemoryOrderBillings {
  constructor(private readonly corrections: MemoryCorrections) {
    super();
  }

  override async lock(orderId: string): Promise<OrderBilling | null> {
    const billing = await super.lock(orderId);
    if (billing === null) {
      return null;
    }
    const live = (await this.corrections.liveDepartingFor([orderId])).has(orderId);
    return OrderBilling.fromSnapshot({
      ...billing.toSnapshot(),
      partial: billing.toSnapshot().partial || live,
    });
  }
}

/** La valeur offerte réécrite, gardée pour l'assertion. */
export class RecordingOfferedValues extends OrderOfferedValueRevaluation {
  readonly written: { readonly orderId: string; readonly value: OrderOfferedValue }[] = [];

  revalue(orderId: string, value: OrderOfferedValue): Promise<void> {
    this.written.push({ orderId, value });
    return Promise.resolve();
  }
}

/** Le solde posé d'une commande remise entière. */
export function settledBilling(order: DeliveryNoteOrderProgress): OrderBillingSnapshot {
  return {
    orderId: order.orderId,
    reference: order.orderNumber,
    status: "fulfilled",
    partial: false,
    receivedOn: RECEIVED_ON,
    orderAmounts: AMOUNTS,
    billable: AMOUNTS,
    settledOn: RECEIVED_ON,
  };
}

/** Tout ce que le guichet reçoit, en doubles, la commande remise et soldée. */
export async function correctionScene(order: DeliveryNoteOrderProgress = remittedOrder()) {
  const progress = new InMemoryOrderProgress();
  progress.put(order);
  const notes = new InMemoryDeliveryNotes();
  const note = DeliveryNote.planFromOrder("dn_1", order, new Date(1_000));
  note.handOver(HANDED_OVER_AT, RECEIVED_ON);
  await notes.save(note);
  const corrections = new MemoryCorrections();
  const billings = new CorrectionAwareBillings(corrections);
  billings.put(settledBilling(order));
  const engagements = new FixedEngagements();
  const settlement = new RecordingSettlement();
  const closer = billingCloserOf(notes, billings, engagements, settlement);
  const subjects = new FixedSubjects();
  const quotes = new FixedQuotes();
  const adjustments = new FixedFrozenAdjustments();
  adjustments.byOrder.set(order.orderId, RULES);
  const parts = new RecordingNoteDiscounts();
  const events = new RecordingPublisher();
  const offers = new RecordingOfferedValues();
  // Le verrou du prix d'origine : aucun remplacement tant que le test n'en pose pas.
  const lockLinks: OrderSupplementLinkRecord[] = [];
  const lockApprovals: ApprovedProposalRecord[] = [];
  // Aucun complément de geste tant que le test n'en pose pas.
  const gestureSupplements: GestureSupplement[] = [];
  const judge = new DeliveredCorrectionJudge(
    notes,
    subjects,
    quotes,
    closer,
    adjustments,
    new OriginalPriceLock(new FixedSupplementLinks(lockLinks), new FixedApprovals(lockApprovals)),
    corrections,
    new FixedGestureSupplements(gestureSupplements),
  );
  const writing = new DeliveredCorrectionWriting(
    corrections,
    notes,
    departureRecorderOf(new FixedBasketDiscounts(), parts),
    closer,
    offers,
    events,
    new FixedIdGenerator("cor"),
    new FixedClock(NOW),
  );
  const desk = new DeliveredCorrectionDesking(
    progress,
    progress.scan,
    judge,
    writing,
    inMemoryIntents(),
    new DirectUnitOfWork(),
  );
  return {
    progress,
    notes,
    corrections,
    billings,
    engagements,
    settlement,
    subjects,
    quotes,
    parts,
    events,
    offers,
    desk,
    judge,
    writing,
    lockLinks,
    lockApprovals,
    gestureSupplements,
  };
}
