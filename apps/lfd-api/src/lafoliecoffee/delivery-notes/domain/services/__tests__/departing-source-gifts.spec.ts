import type { DecidedDeparture } from "../../../../orders/domain/ports/shortfall-decision.reader.js";
import type { FrozenBasketDiscount } from "../../../../orders/domain/services/frozen-basket-discounts.js";
import { DeliveredCorrection } from "../../entities/delivered-correction.js";
import { DeliveryNote, type DeliveryNoteSource } from "../../entities/delivery-note.js";
import { DeliveredBelowGesturesError } from "../../errors/departing-gesture-errors.js";
import { DecisionOutsideOrderError } from "../../errors/delivery-note-errors.js";
import { ORDER_TERMS } from "../../value-objects/__tests__/delivery-note-terms.fixture.js";
import type {
  DeliveryNoteLineState,
  DeliveryNoteSourceLine,
} from "../../value-objects/delivery-note-line.js";
import { deliveredCorrectionOutcomeOf } from "../delivered-correction-outcome.js";
import { reviewDepartingOf } from "../delivered-review-lines.js";
import { departingSourceOf } from "../departing-source.js";
import { substitutionDepartingOf } from "../substitution-lines.js";
import { reviewNoteArticlesOf } from "../review-note-articles.js";
import { departingGesture } from "./departing-gesture.fixture.js";

/**
 * Le bon où la ligne payée et la ligne offerte du même article se côtoient
 * (`plan-une-seule-bouteille.md`, § 3, « Le bon remis ») : 2 cidres payés 8 € HT, 3
 * offerts.
 */

const PRICE = 800_000;
const CIDER: DeliveryNoteSourceLine = {
  sku: "CID",
  productName: "Cidre doux",
  unitPriceMillicents: PRICE,
  vatRate: 20,
  quantity: 2,
  saleUnit: "piece",
  lineTotalCents: 1_600,
  unitPriceTtcCents: null,
  lineTotalTtcCents: null,
  pickupDiscountEligible: true,
  gift: false,
};
const GIVEN: DeliveryNoteSourceLine = {
  ...CIDER,
  unitPriceMillicents: 0,
  quantity: 3,
  lineTotalCents: 0,
  gift: true,
};
const ORDER: DeliveryNoteSource = {
  orderId: "ord_1",
  orderNumber: "ORD-548",
  lines: [CIDER, GIVEN],
  terms: { ...ORDER_TERMS, subtotalCents: 1_600, discountCents: 0 },
};
const TEN_PERCENT: FrozenBasketDiscount = {
  orderDiscountId: "od_1",
  promotionId: "promo_1",
  adjustment: { mode: "percent", bp: 1_000 },
  label: null,
  coveredSkus: ["CID"],
};

function decided(
  departing: DecidedDeparture["departing"],
  overrides: Partial<DecidedDeparture> = {},
  discounts: readonly FrozenBasketDiscount[] = [],
): DecidedDeparture {
  return {
    departing,
    adjustments: {
      discounts,
      deliveryFee: null,
      freeDelivery: null,
      lateFee: null,
      deliveryVatMode: null,
      exact: null,
    },
    ...overrides,
  };
}

const shapeOf = (source: { readonly lines: readonly DeliveryNoteLineState[] }) =>
  source.lines.map((line) => [line.quantity, line.lineTotalCents, line.gift]);

function handedOver(source: DeliveryNoteSource): DeliveryNote {
  const note = DeliveryNote.planFromOrder("dn_1", source, new Date(1));
  note.handOver(new Date(2), "2026-01-10");
  return note;
}

describe("departingSourceOf — payé et offert", () => {
  it("4 partent : 2 payés, 2 offerts, le montant ne bouge pas", () => {
    const source = departingSourceOf(ORDER, decided([{ sku: "CID", quantity: 4 }]));
    expect(shapeOf(source)).toEqual([
      [2, 1_600, false],
      [2, 0, true],
    ]);
    expect(source.terms.subtotalCents).toBe(1_600);
  });

  it("1 part : une payée manque, aucune offerte ne part", () => {
    const source = departingSourceOf(ORDER, decided([{ sku: "CID", quantity: 1 }]));
    expect(shapeOf(source)).toEqual([
      [1, 800, false],
      [0, 0, true],
    ]);
  });

  it("🔴 une remise de panier sur le cidre ne porte que sur les payés", () => {
    const source = departingSourceOf(
      ORDER,
      decided([{ sku: "CID", quantity: 4 }], {}, [TEN_PERCENT]),
    );
    expect(source.terms.discountCents).toBe(160);
  });

  it("refuse plus que la commande", () => {
    expect(() => departingSourceOf(ORDER, decided([{ sku: "CID", quantity: 6 }]))).toThrow(
      DecisionOutsideOrderError,
    );
  });
});

describe("les gestes commerciaux", () => {
  const offered = (quantity: number) =>
    departingGesture({ sku: "CID", quantity, chainUnitMillicents: PRICE });

  it("un geste ne touche que les payés : le cadeau garde sa ligne", () => {
    const source = departingSourceOf(
      ORDER,
      decided([{ sku: "CID", quantity: 5 }], { gestures: [offered(1)] }),
    );
    expect(source.lines.map((line) => [line.quantity, line.gift, line.gesture?.mode])).toEqual([
      [1, false, undefined],
      [1, false, "offered"],
      [3, true, undefined],
    ]);
  });

  it("🔴 trois gestes offerts sur 5 livrés dont 3 offerts : refusés, il n'y a que 2 payés", () => {
    expect(() =>
      departingSourceOf(ORDER, decided([{ sku: "CID", quantity: 5 }], { gestures: [offered(3)] })),
    ).toThrow(DeliveredBelowGesturesError);
  });
});

describe("un cidre remplacé", () => {
  it("🔴 payé : le livré dit ses offerts, et le bon réaligné garde 8 €, pas 16 €", () => {
    const note = handedOver(ORDER);
    const { departing, lines } = substitutionDepartingOf(ORDER, note, [
      { replaced: { sku: "CID", quantity: 1 }, replacementSku: "JUS" },
    ]);

    expect(departing).toEqual([{ sku: "CID", quantity: 4, offered: 3 }]);
    expect(lines[0]?.replaced).not.toHaveProperty("offered");
    const outcome = deliveredCorrectionOutcomeOf(ORDER, note, decided(departing));
    note.correctAfterHandover(outcome.source);
    expect(shapeOf(note.toState())).toEqual([
      [1, 800, false],
      [3, 0, true],
    ]);
    // Réaligné sur la correction rangée : le même bon.
    expect(note.matches(departingSourceOf(ORDER, decided(departing)))).toBe(true);
    // Sans la part offerte, il ferait payer un cidre de plus.
    const forgotten = departingSourceOf(ORDER, decided([{ sku: "CID", quantity: 4 }]));
    expect(forgotten.terms.subtotalCents).toBe(1_600);
  });

  /** Régression : l'agrégat ne recopiait que l'article et la quantité, et le réalignement facturait 16 €. */
  it("🔴 la correction enregistrée garde la part offerte", () => {
    const correction = DeliveredCorrection.record(
      {
        id: "corr_1",
        orderId: "ord_1",
        departing: [{ sku: "CID", quantity: 4, offered: 3 }],
        reasonCode: "other",
        reason: "",
        recordedByStaffId: "staff_1",
        recordedAt: new Date(3),
        proposalId: "prop_1",
      },
      null,
    );
    expect(correction.departing).toEqual([{ sku: "CID", quantity: 4, offered: 3 }]);
  });

  it("par la revue, le même partage ; une revue suivante ne le perd pas", () => {
    const note = handedOver(ORDER);
    const { departing } = reviewDepartingOf(ORDER, note, {
      corrections: [],
      replacements: [
        {
          replaced: { sku: "CID", quantity: 1 },
          originalKept: false,
          pricing: null,
          replacement: { sku: "JUS", quantity: 1, saleUnit: "piece" },
        },
      ],
    });
    expect(departing).toEqual([{ sku: "CID", quantity: 4, offered: 3 }]);

    note.correctAfterHandover(departingSourceOf(ORDER, decided(departing ?? [])));
    const next = reviewDepartingOf(ORDER, note, {
      corrections: [{ sku: "CID", delivered: 3 }],
      replacements: [],
    });
    expect(next.corrected).toEqual([{ sku: "CID", quantity: 3, offered: 2 }]);
  });

  it("les payés d'abord, puis les offerts : le remplacé dit sa part offerte", () => {
    const { lines } = substitutionDepartingOf(ORDER, handedOver(ORDER), [
      { replaced: { sku: "CID", quantity: 3 }, replacementSku: "JUS" },
    ]);
    expect(lines[0]?.replaced.offered).toBe(1);
  });
});

describe("un article seulement offert, remplacé", () => {
  it("🔴 toutes ses pièces étaient offertes, marquées au bon ou non", () => {
    const only = { ...ORDER, lines: [{ ...CIDER, sku: "GAL" }, GIVEN] };
    const unmarked = only.lines.map(({ gift: _gift, ...line }) => line);
    for (const lines of [only.lines, unmarked]) {
      const { lines: replaced } = substitutionDepartingOf(only, handedOver({ ...only, lines }), [
        { replaced: { sku: "CID", quantity: 2 }, replacementSku: "JUS" },
      ]);
      expect(replaced[0]?.replaced).toMatchObject({ quantity: 2, offered: 2 });
    }
  });
});

describe("la marque du bon", () => {
  it("🔴 un bon d'avant la marque dit toujours sa commande : rien ne se réécrit", () => {
    const before = [
      { ...CIDER, quantity: 2 },
      { ...GIVEN, sku: "JUS" },
    ];
    const unmarked = before.map(({ gift: _gift, ...line }) => line);
    const note = handedOver({ ...ORDER, lines: unmarked });
    expect(note.matches({ ...ORDER, lines: before })).toBe(true);
  });

  it("l'article de la revue compte ses offerts à part, à son prix payé", () => {
    expect(reviewNoteArticlesOf(ORDER.lines)).toEqual([
      expect.objectContaining({
        sku: "CID",
        quantity: 5,
        offeredQuantity: 3,
        unitPriceMillicents: PRICE,
        atOrderPriceCents: 1_600,
      }),
    ]);
  });
});
