import { DeliveryNote, type DeliveryNoteSource } from "../delivery-note.js";
import { DeliveryNoteTransitionRefusedError } from "../../errors/delivery-note-errors.js";

/**
 * `reissueForCorrectedExternalNumber` (plan
 * `reference-de-commande-du-client.md`, § 4) : la référence de commande du
 * client corrigée fait monter la version du bon sans toucher à ses lignes.
 * Instants comparés entre eux.
 */

const PLANNED_AT = new Date(1_000);
const PRINTED_AT = new Date(2_000);
const HANDED_OVER_AT = new Date(3_000);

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
    deliveryFeeCents: 0,
    deliveryVatMode: null,
    lateFeeCents: 0,
    lateFeeAdjustment: null,
    vatShares: [{ rate: 5.5, amountCents: 55 }],
    vatCents: 55,
    totalCents: 1_055,
  },
};

function planned(): DeliveryNote {
  return DeliveryNote.planFromOrder("dn_1", ORDER, PLANNED_AT);
}

describe("DeliveryNote.reissueForCorrectedExternalNumber", () => {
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
      "remis",
      (note: DeliveryNote) => {
        note.handOver(HANDED_OVER_AT, "2030-01-10");
        return note;
      },
    ],
  ])("un bon %s monte d'une version, sous sa cause, lignes et état inchangés", (_, stage) => {
    const note = stage(planned());
    const before = note.toState();

    note.reissueForCorrectedExternalNumber();

    const after = note.toState();
    expect(after.contentVersion).toBe((before.contentVersion ?? 1) + 1);
    expect(note.contentChangeCause).toBe("external_number_corrected");
    expect(after.lines).toEqual(before.lines);
    expect(after.terms).toEqual(before.terms);
    expect(after.status).toBe(before.status);
    expect(note.matches(ORDER)).toBe(true);
  });

  it("un papier déjà imprimé est à réimprimer : il ne dit plus la bonne référence", () => {
    const note = planned();
    note.recordPrint(PRINTED_AT, "staff_1");
    expect(note.reprintNeeded).toBe(false);

    note.reissueForCorrectedExternalNumber();

    expect(note.reprintNeeded).toBe(true);
  });

  it("chaque correction monte la version d'un cran", () => {
    const note = planned();

    note.reissueForCorrectedExternalNumber();
    note.reissueForCorrectedExternalNumber();

    expect(note.toState().contentVersion).toBe(3);
  });

  it("refuse un bon annulé : il ne part plus, il n'a rien à redire", () => {
    const note = planned();
    note.void(PLANNED_AT);

    expect(() => {
      note.reissueForCorrectedExternalNumber();
    }).toThrow(DeliveryNoteTransitionRefusedError);
    expect(note.toState().contentVersion).toBe(1);
    expect(note.contentChangeCause).toBeNull();
  });
});
