import type { FrozenOrderAdjustments } from "../../../../orders/domain/ports/shortfall-decision.reader.js";
import {
  SUPPLEMENT_ORIGIN,
  supplementDraft,
} from "../../../../orders/domain/entities/__tests__/supplement-origin.fixture.js";
import type { OrderLineInput } from "../../../../orders/domain/value-objects/order-line.js";
import { DeliveryNote, type DeliveryNoteSource } from "../../entities/delivery-note.js";
import type { DeliveryNoteSourceLine } from "../../value-objects/delivery-note-line.js";
import { deliveredCorrectionOutcomeOf } from "../delivered-correction-outcome.js";
import {
  ceilingBaselineOf,
  ensureReviewInputHolds,
  reviewDepartingOf,
  type DeliveredReviewRequest,
} from "../delivered-review-lines.js";
import { deliveredReviewOutcomeOf } from "../delivered-review-outcome.js";
import { departingSourceOf } from "../departing-source.js";

/**
 * Les fixtures de « Revoir le bon remis », en pur : 40 croissants remis, et
 * la revue entière composée comme le juge la compose.
 */

/** Le remplaçant des fixtures (`bread`) : il tient ici le rôle du pain au chocolat. */
export const REPLACEMENT_SKU = "PAI-CAMPAGNE";
export const PLANNED_AT = new Date(1_000);
const HANDED_OVER_AT = new Date(3_000);

/** 40 croissants à 1,30 € HT, TVA 5,5 % : 52,00 € HT. */
export const CROISSANTS: DeliveryNoteSourceLine = {
  sku: "CRO",
  productName: "Croissant au beurre",
  unitPriceMillicents: 130_000,
  vatRate: 5.5,
  quantity: 40,
  saleUnit: "piece",
  lineTotalCents: 5_200,
  unitPriceTtcCents: null,
  lineTotalTtcCents: null,
  pickupDiscountEligible: true,
};

export const ORDER: DeliveryNoteSource = {
  orderId: "ord_origin",
  orderNumber: "ORD-1184",
  lines: [CROISSANTS],
  terms: {
    subtotalCents: 5_200,
    ttcTerms: null,
    discountCents: 0,
    voucherDiscountCents: 0,
    deliveryFeeCents: 0,
    deliveryVatMode: "standard",
    lateFeeCents: 0,
    lateFeeAdjustment: null,
    vatShares: [{ rate: 5.5, amountCents: 286 }],
    vatCents: 286,
    totalCents: 5_486,
  },
};

export const RULES: FrozenOrderAdjustments = {
  discounts: [],
  deliveryFee: null,
  freeDelivery: null,
  lateFee: null,
  deliveryVatMode: "standard",
  exact: null,
};

export function handedOverNote(order: DeliveryNoteSource = ORDER): DeliveryNote {
  const note = DeliveryNote.planFromOrder("dn_origin", order, PLANNED_AT);
  note.handOver(HANDED_OVER_AT, "2030-01-10");
  return note;
}

export function request(overrides: Partial<DeliveredReviewRequest> = {}): DeliveredReviewRequest {
  return {
    corrections: [{ sku: "CRO", delivered: 36 }],
    replacements: [
      {
        replaced: { sku: "CRO", quantity: 10 },
        originalKept: false,
        pricing: null,
        replacement: { sku: REPLACEMENT_SKU, quantity: 10, saleUnit: "piece" },
      },
    ],
    extras: [],
    gestures: [],
    replacementPricing: "as_ordered",
    ...overrides,
  };
}

/** La revue entière, comme le juge la compose : bon corrigé en mémoire, puis remplacements. */
export function review(
  input: DeliveredReviewRequest,
  supplementLines: readonly OrderLineInput[],
  extrasLines: readonly OrderLineInput[] = [],
  order: DeliveryNoteSource = ORDER,
) {
  const note = handedOverNote(order);
  const { corrected, departing, lines } = reviewDepartingOf(order, note, input);
  const correction = deliveredCorrectionOutcomeOf(order, note, {
    departing: departing ?? [],
    adjustments: RULES,
  });
  const { baseline, substituted } = ceilingBaselineOf(input, corrected, departing, lines);
  const correctedSource =
    baseline === null
      ? null
      : departingSourceOf(order, { departing: baseline, adjustments: RULES });
  return deliveredReviewOutcomeOf({
    reference: order.orderNumber,
    billableBeforeCents: correction.billableBeforeCents,
    correction,
    corrected:
      correctedSource === null
        ? note.toState()
        : { lines: correctedSource.lines, terms: correctedSource.terms, plannedAt: PLANNED_AT },
    lines: substituted,
    supplement: { origin: SUPPLEMENT_ORIGIN, draft: supplementDraft(supplementLines) },
    extrasSupplement:
      extrasLines.length === 0
        ? null
        : { origin: SUPPLEMENT_ORIGIN, draft: supplementDraft(extrasLines) },
    gestureSupplement: null,
    replacementPricing: ensureReviewInputHolds(order.orderNumber, input),
    discounts: [],
  });
}
