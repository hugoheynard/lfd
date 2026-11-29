import { DeliveryNote, type DeliveryNoteSource } from "../delivery-note.js";
import { DeliveryNoteTransitionRefusedError } from "../../errors/delivery-note-errors.js";
import { DeliveredCorrectionUnchangedError } from "../../errors/delivered-correction-errors.js";
import { departingSourceOf } from "../../services/departing-source.js";

/**
 * `correctAfterHandover` (`plan-pointage-avant-facture.md`, §§ 33 et 34) : la
 * seule réécriture d'un bon remis. Instants et jours comparés entre eux.
 */

const PLANNED_AT = new Date(1_000);
const HANDED_OVER_AT = new Date(3_000);
const RECEIVED_ON = "2030-01-10";

/** 10 croissants à 1,00 € HT, 5,5 % ; frais de livraison fixes de 8,00 €. */
const ORDER: DeliveryNoteSource = {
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
  terms: {
    subtotalCents: 1_000,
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
    vatCents: 215,
    totalCents: 2_015,
  },
};

const CORRECTED = departingSourceOf(ORDER, {
  departing: [{ sku: "CRO", quantity: 6 }],
  adjustments: {
    discounts: [],
    deliveryFee: { mode: "amount", cents: 800 },
    freeDelivery: null,
    lateFee: null,
    deliveryVatMode: "standard",
    exact: null,
  },
});

function handedOver(): DeliveryNote {
  const note = DeliveryNote.planFromOrder("dn_1", ORDER, PLANNED_AT);
  note.handOver(HANDED_OVER_AT, RECEIVED_ON);
  return note;
}

describe("DeliveryNote.correctAfterHandover", () => {
  it("réécrit les lignes et l'en-tête, garde la remise et le jour, monte la version sous sa cause", () => {
    const note = handedOver();

    note.correctAfterHandover(CORRECTED);

    const state = note.toState();
    expect(state).toMatchObject({
      status: "handed_over",
      handedOverAt: HANDED_OVER_AT,
      receivedOn: RECEIVED_ON,
      contentVersion: 2,
    });
    expect(state.lines.map((line) => [line.sku, line.quantity, line.lineTotalCents])).toEqual([
      ["CRO", 6, 600],
    ]);
    expect(state.terms?.totalCents).toBe(1_593);
    expect(note.contentChangeCause).toBe("corrected_after_handover");
    expect(note.matches(CORRECTED)).toBe(true);
  });

  it.each([
    ["prévu", (note: DeliveryNote) => note],
    [
      "préparé",
      (note: DeliveryNote) => {
        note.prepare(PLANNED_AT);
        return note;
      },
    ],
    [
      "annulé",
      (note: DeliveryNote) => {
        note.void(PLANNED_AT);
        return note;
      },
    ],
  ])("refuse un bon %s, sans rien changer", (_label, stateOf) => {
    const note = stateOf(DeliveryNote.planFromOrder("dn_1", ORDER, PLANNED_AT));
    const before = note.toState();

    expect(() => note.correctAfterHandover(CORRECTED)).toThrow(DeliveryNoteTransitionRefusedError);
    expect(note.toState()).toEqual(before);
  });

  it("refuse un contenu qui ne change pas : la version ne monte pas", () => {
    const note = handedOver();

    expect(() => note.correctAfterHandover(ORDER)).toThrow(DeliveredCorrectionUnchangedError);
    expect(note.toState().contentVersion).toBe(1);
    expect(note.contentChangeCause).toBeNull();
  });

  it("se corrige une seconde fois : la version monte encore", () => {
    const note = handedOver();
    note.correctAfterHandover(CORRECTED);

    note.correctAfterHandover(ORDER);

    expect(note.toState().contentVersion).toBe(3);
    expect(note.toState().terms?.totalCents).toBe(2_015);
  });
});
