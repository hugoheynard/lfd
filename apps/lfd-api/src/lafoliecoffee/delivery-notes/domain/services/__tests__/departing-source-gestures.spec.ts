import { columnDiscounts } from "../../../../orders/domain/services/__tests__/frozen-basket-discounts.fixture.js";
import type { DecidedDeparture } from "../../../../orders/domain/ports/shortfall-decision.reader.js";
import { DeliveryNote, type DeliveryNoteSource } from "../../entities/delivery-note.js";
import {
  DeliveredBelowGesturesError,
  GestureOnTaxIncludedOrderError,
} from "../../errors/departing-gesture-errors.js";
import { ORDER_TERMS } from "../../value-objects/__tests__/delivery-note-terms.fixture.js";
import type { DeliveryNoteSourceLine } from "../../value-objects/delivery-note-line.js";
import { departingSourceOf } from "../departing-source.js";
import { departingGesture, halfPriceGesture } from "./departing-gesture.fixture.js";

/**
 * Le bon découpé par ses gestes commerciaux (`plan-geste-sur-le-bon.md`,
 * § 2.3) : 50 pains à 0,952 € HT, 10 offerts, 10 à −50 %.
 */

const CHAIN = 95_200;
const HALF = 47_600;

function bread(overrides: Partial<DeliveryNoteSourceLine> = {}): DeliveryNoteSourceLine {
  return {
    sku: "CRO",
    productName: "Pain sandwich",
    unitPriceMillicents: CHAIN,
    vatRate: 5.5,
    quantity: 50,
    saleUnit: "piece",
    lineTotalCents: 4_760,
    unitPriceTtcCents: null,
    lineTotalTtcCents: null,
    pickupDiscountEligible: true,
    ...overrides,
  };
}

function orderOf(...lines: DeliveryNoteSourceLine[]): DeliveryNoteSource {
  return { orderId: "ord_1", orderNumber: "ORD-548", lines, terms: ORDER_TERMS };
}

const OFFERED = departingGesture({ quantity: 10, chainUnitMillicents: CHAIN });
const HALVED = halfPriceGesture({
  quantity: 10,
  chainUnitMillicents: CHAIN,
  unitPriceMillicents: HALF,
});

function decided(overrides: Partial<DecidedDeparture> = {}): DecidedDeparture {
  return {
    departing: [{ sku: "CRO", quantity: 50 }],
    adjustments: {
      discounts: [],
      deliveryFee: null,
      freeDelivery: null,
      lateFee: null,
      deliveryVatMode: null,
      exact: null,
    },
    gestures: [HALVED, OFFERED],
    ...overrides,
  };
}

const shapeOf = (source: DeliveryNoteSource) =>
  source.lines.map((line) => [line.quantity, line.unitPriceMillicents, line.lineTotalCents]);

describe("departingSourceOf — les gestes commerciaux", () => {
  it("🔴 30 au prix de la commande, puis une ligne par geste dans l'ordre des rangs ; l'en-tête suit", () => {
    const source = departingSourceOf(orderOf(bread()), decided());

    expect(shapeOf(source)).toEqual([
      [30, CHAIN, 2_856],
      [10, 0, 0],
      [10, HALF, 476],
    ]);
    expect(source.lines.map((line) => line.gesture ?? null)).toEqual([
      null,
      { mode: "offered", chainUnitMillicents: CHAIN, reasonCode: "damaged_goods" },
      { mode: "percent", value: 5_000, chainUnitMillicents: CHAIN, reasonCode: "damaged_goods" },
    ]);
    expect(source.terms.subtotalCents).toBe(3_332);
    expect(source.terms.totalCents).toBe(3_515);
  });

  it("tout sous geste : aucune ligne à zéro au prix de la commande ; tout offrir est possible", () => {
    const source = departingSourceOf(
      orderOf(bread()),
      decided({ gestures: [departingGesture({ quantity: 50, chainUnitMillicents: CHAIN })] }),
    );

    expect(shapeOf(source)).toEqual([[50, 0, 0]]);
    expect(source.terms.totalCents).toBe(0);
  });

  it("un article sans geste garde sa ligne telle quelle, à zéro s'il n'est pas parti", () => {
    const other = bread({ sku: "PAC", quantity: 4, lineTotalCents: 381 });
    const source = departingSourceOf(orderOf(bread(), other), decided());

    expect(source.lines[3]).toMatchObject({ sku: "PAC", quantity: 0, lineTotalCents: 0 });
  });

  it("🔴 au poids, une part se chiffre au kilo, en grammes", () => {
    const loaf = bread({ saleUnit: "weight", quantity: 2_000, lineTotalCents: 190 });
    const source = departingSourceOf(
      orderOf(loaf),
      decided({
        departing: [{ sku: "CRO", quantity: 2_000 }],
        gestures: [{ ...HALVED, quantity: 500 }],
      }),
    );

    expect(shapeOf(source)).toEqual([
      [1_500, CHAIN, 143],
      [500, HALF, 24],
    ]);
  });

  it("🔴 les options se répartissent dans l'ordre des parts, jamais recopiées", () => {
    const option = (group: string, choice: string, quantity: number, position: number) => ({
      group,
      groupName: group,
      choice,
      choiceLabel: choice,
      quantity,
      position,
    });
    const line = bread({
      optionChoices: [
        option("tranchage", "tranché", 34, 0),
        option("tranchage", "entier", 10, 1),
        option("cuisson", "bien cuit", 50, 2),
      ],
    });

    const source = departingSourceOf(orderOf(line), decided());

    expect(
      source.lines.map((one) =>
        (one.optionChoices ?? []).map(({ choice, quantity }) => [choice, quantity]),
      ),
    ).toEqual([
      [
        ["tranché", 30],
        ["bien cuit", 30],
      ],
      [
        ["tranché", 4],
        ["entier", 6],
        ["bien cuit", 10],
      ],
      [
        ["entier", 4],
        ["bien cuit", 10],
      ],
    ]);
  });

  it("une remise en pourcentage suit le montant réduit ; un montant fixe reste entier", () => {
    const withRule = (adjustment: Parameters<typeof columnDiscounts>[0]) =>
      departingSourceOf(
        orderOf(bread()),
        decided({
          adjustments: { ...decided().adjustments, discounts: columnDiscounts(adjustment) },
        }),
      ).terms.discountCents;

    expect(withRule({ mode: "percent", bp: 1_000 })).toBe(333);
    expect(withRule({ mode: "amount", cents: 500 })).toBe(500);
  });

  it("le TTC scellé d'une part vient de son HT à elle", () => {
    const sealed = bread({ unitPriceTtcCents: 100, lineTotalTtcCents: 5_022 });
    const [normal, offered, halved] = departingSourceOf(orderOf(sealed), decided()).lines;

    expect(normal).toMatchObject({ unitPriceTtcCents: 100, lineTotalTtcCents: 3_013 });
    expect(offered).toMatchObject({ unitPriceTtcCents: 0, lineTotalTtcCents: 0 });
    expect(halved).toMatchObject({ unitPriceTtcCents: 51, lineTotalTtcCents: 502 });
  });

  it("est idempotente : appliquée à sa propre sortie, elle la rend", () => {
    const once = departingSourceOf(orderOf(bread()), decided());

    expect(departingSourceOf(once, decided())).toEqual(once);
  });

  it("refuse un livré sous ses gestes, et une commande composée en TTC", () => {
    expect(() =>
      departingSourceOf(orderOf(bread()), decided({ departing: [{ sku: "CRO", quantity: 19 }] })),
    ).toThrow(DeliveredBelowGesturesError);
    expect(() =>
      departingSourceOf(
        orderOf(bread()),
        decided({
          adjustments: {
            ...decided().adjustments,
            exact: { voucherTtcCents: 0, deliveryFeeTtcCents: 0 },
          },
        }),
      ),
    ).toThrow(GestureOnTaxIncludedOrderError);
  });
});

describe("DeliveryNote.matches — deux gestes de même total ne se confondent pas", () => {
  const noteOf = (decision: DecidedDeparture) =>
    DeliveryNote.planFromOrder("dn_1", departingSourceOf(orderOf(bread()), decision), new Date(1));

  it("reconnaît ses propres gestes", () => {
    expect(noteOf(decided()).matches(departingSourceOf(orderOf(bread()), decided()))).toBe(true);
  });

  it("🔴 −50 % et 0,476 € consentis : même prix, même total, gestes différents", () => {
    const consented = decided({
      gestures: [OFFERED, { ...HALVED, mode: "unit_price", value: HALF }],
    });

    expect(noteOf(decided()).matches(departingSourceOf(orderOf(bread()), consented))).toBe(false);
  });

  it("relu de son état, il dit les mêmes gestes", () => {
    const note = DeliveryNote.rehydrate(noteOf(decided()).toState());

    expect(note.matches(departingSourceOf(orderOf(bread()), decided()))).toBe(true);
  });
});
