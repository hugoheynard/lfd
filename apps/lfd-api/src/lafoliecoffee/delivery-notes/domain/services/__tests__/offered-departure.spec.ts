import type { DeliveryNoteSource } from "../../entities/delivery-note.js";
import { offeredDepartureOf } from "../offered-departure.js";

/**
 * L'offre appliquée au bon recomposé d'une offerte : les termes de la
 * composition restent, la TVA, ses parts et le total tombent à zéro, et ce
 * qu'ils disaient devient la valeur offerte.
 */

const RECOMPOSED: DeliveryNoteSource = {
  orderId: "ord_1",
  orderNumber: "ORD-7",
  lines: [],
  terms: {
    subtotalCents: 600,
    discountCents: 0,
    voucherDiscountCents: 0,
    deliveryFeeCents: 800,
    deliveryVatMode: "standard",
    lateFeeCents: 0,
    lateFeeAdjustment: null,
    vatShares: [
      { rate: 5.5, amountCents: 33 },
      { rate: 20, amountCents: 160 },
    ],
    vatCents: 193,
    totalCents: 1_593,
    ttcTerms: null,
  },
};

describe("offeredDepartureOf", () => {
  it("garde les termes de la composition, met le dû à zéro, et rend la valeur", () => {
    const { source, value } = offeredDepartureOf(RECOMPOSED);

    expect(source.terms).toEqual({
      ...RECOMPOSED.terms,
      vatShares: [],
      vatCents: 0,
      totalCents: 0,
    });
    expect(value).toEqual({
      totalCents: 1_593,
      htCents: 1_400,
      vatCents: 193,
      vatShares: [
        { rate: 5.5, amountCents: 33 },
        { rate: 20, amountCents: 160 },
      ],
    });
  });

  it("un bon composé en TTC perd aussi ses parts par taux, et garde ses TTC de termes", () => {
    const exact: DeliveryNoteSource = {
      ...RECOMPOSED,
      terms: {
        ...RECOMPOSED.terms,
        ttcTerms: {
          discountCents: 0,
          voucherCents: 0,
          deliveryFeeCents: 960,
          byRate: [{ rate: 5.5, ttcCents: 633, htCents: 600, vatCents: 33 }],
        },
      },
    };

    const { source } = offeredDepartureOf(exact);

    expect(source.terms.ttcTerms).toEqual({
      discountCents: 0,
      voucherCents: 0,
      deliveryFeeCents: 960,
      byRate: [],
    });
  });

  it("des parts illisibles ne s'inventent pas : une valeur sans parts", () => {
    const { value } = offeredDepartureOf({
      ...RECOMPOSED,
      terms: { ...RECOMPOSED.terms, vatShares: null },
    });

    expect(value.vatShares).toEqual([]);
  });
});
