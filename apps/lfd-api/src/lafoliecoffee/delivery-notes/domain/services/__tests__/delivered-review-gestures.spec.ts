import type { OrderLinePriceLimit } from "../../../../orders/domain/ports/order-line-price-limits.reader.js";
import { movableOrder } from "../../../application/__tests__/review-gesture-doubles.js";
import {
  ensureGesturesFit,
  mergedGesturesOf,
  noteGesturesOf,
  sameGestures,
  type SaidGesture,
} from "../delivered-review-gestures.js";
import { broughtBackOf, recopiedGesturesOf } from "../moved-gestures.js";
import { changesGestures, gesturesSeenOf, sameGesturesSeen } from "../review-gestures-seen.js";
import { ORDER } from "./delivered-review.fixture.js";
import { departingGesture, halfPriceGesture } from "./departing-gesture.fixture.js";

/**
 * Les gestes commerciaux d'une revue, en pur (`plan-geste-sur-le-bon.md`,
 * §§ 2.2, 2.4 et 4.2) : le prix figé de la commande pour base, sa limite figée
 * pour limite, et « touché » jugé contre l'état vivant.
 */

const CHAIN = ORDER.lines[0]?.unitPriceMillicents ?? 0;
const NAME = ORDER.lines[0]?.productName ?? "";

function said(overrides: Partial<SaidGesture> = {}): SaidGesture {
  return {
    sku: "CRO",
    quantity: 6,
    mode: "percent",
    value: 5_000,
    reasonCode: "damaged_goods",
    reasonNote: "",
    ...overrides,
  };
}

function limit(lowestUnitMillicents: number | null): ReadonlyMap<string, OrderLinePriceLimit> {
  return new Map([["CRO", { kind: "known", lowestUnitMillicents }]]);
}

function refusalOf(run: () => unknown): { readonly code: unknown; readonly message: string } {
  try {
    run();
  } catch (error: unknown) {
    if (error instanceof Error) {
      return { code: "code" in error ? error.code : null, message: error.message };
    }
  }
  throw new Error("Aucun refus.");
}

describe("noteGesturesOf — au prix de la commande, jamais retarifé", () => {
  it("🔴 plusieurs gestes sur un article, dans l'ordre de la saisie", () => {
    const gestures = noteGesturesOf(
      ORDER,
      [said({ mode: "offered", value: null, quantity: 10 }), said({ quantity: 10 })],
      limit(null),
    );

    expect(gestures).toMatchObject([
      { rank: 1, quantity: 10, chainUnitMillicents: CHAIN, unitPriceMillicents: 0 },
      { rank: 2, quantity: 10, chainUnitMillicents: CHAIN, unitPriceMillicents: CHAIN / 2 },
    ]);
  });

  it("🔴 la limite figée refuse, en nommant l'article et le maximum", () => {
    const refusal = refusalOf(() => noteGesturesOf(ORDER, [said()], limit(CHAIN * 0.6)));

    expect(refusal.code).toBe("delivery_notes.gesture.below_price_limit");
    expect(refusal.message).toContain(`au plus −40 % sur « ${NAME} »`);
  });

  it("le geste qui tombe pile sur la limite passe", () => {
    expect(
      noteGesturesOf(ORDER, [said({ value: 4_000 })], limit(CHAIN * 0.6))[0]?.unitPriceMillicents,
    ).toBe(CHAIN * 0.6);
  });

  it("🔴 un prix déjà à sa limite le dit, et jamais « au plus 0 % »", () => {
    const refusal = refusalOf(() => noteGesturesOf(ORDER, [said({ value: 1 })], limit(CHAIN)));

    expect(refusal.code).toBe("delivery_notes.gesture.at_price_limit");
    expect(refusal.message).toContain(`« ${NAME} »`);
    expect(refusal.message).toContain("déjà à sa limite");
    expect(refusal.message).not.toContain("0 %");
    // À un millicentime de la limite, la marge s'arrondit à zéro : même phrase.
    expect(
      refusalOf(() => noteGesturesOf(ORDER, [said({ value: 100 })], limit(CHAIN - 1))).code,
    ).toBe("delivery_notes.gesture.at_price_limit");
  });

  it("🔴 une commande sans trace de prix : la limite n'est pas connue, pas absente", () => {
    for (const limits of [new Map(), new Map([["CRO", { kind: "unknown" as const }]])]) {
      expect(refusalOf(() => noteGesturesOf(ORDER, [said()], limits)).code).toBe(
        "delivery_notes.gesture.price_limit_unknown",
      );
    }
  });

  it.each([
    ["« Autre » sans texte", { reasonCode: "other", reasonNote: "  " }, "gesture_reason_missing"],
    ["un prix sans valeur", { mode: "unit_price", value: null }, "gesture_value_mismatch"],
    ["« offert » avec une valeur", { mode: "offered", value: 1 }, "gesture_value_mismatch"],
    ["un article hors du bon", { sku: "BRI" }, "gesture_not_on_note"],
  ] as const)("%s est refusé", (_case, overrides, kind) => {
    expect(refusalOf(() => noteGesturesOf(ORDER, [said(overrides)], limit(null))).code).toBe(
      `delivery_notes.delivered_review.${kind}`,
    );
  });

  it.each([
    ["un prix par article égal au prix", { mode: "unit_price", value: CHAIN }, "price_not_lower"],
    ["un pourcentage hors bornes", { value: 10_001 }, "value_invalid"],
  ] as const)("%s est refusé, article nommé", (_case, overrides, kind) => {
    const refusal = refusalOf(() => noteGesturesOf(ORDER, [said(overrides)], limit(null)));

    expect(refusal.code).toBe(`delivery_notes.gesture.${kind}`);
    expect(refusal.message).toContain(NAME);
  });
});

describe("ensureGesturesFit — jamais plus que ce qui reste parti", () => {
  it("la somme des gestes d'un article compte, pas chacun", () => {
    const six = [{ sku: "CRO", quantity: 6 }];

    expect(() => ensureGesturesFit(ORDER, six, [{ sku: "CRO", quantity: 6 }])).not.toThrow();
    expect(
      refusalOf(() =>
        ensureGesturesFit(ORDER, six, [
          { sku: "CRO", quantity: 4 },
          { sku: "CRO", quantity: 3 },
        ]),
      ).code,
    ).toBe("delivery_notes.delivered_review.gesture_more_than_delivered");
  });
});

describe("sameGestures — « touché » contre l'état vivant", () => {
  it("l'ordre et les espaces du texte ne comptent pas", () => {
    const other = said({ reasonCode: "other", reasonNote: "écrasés" });

    expect(sameGestures([said(), other], [{ ...other, reasonNote: " écrasés " }, said()])).toBe(
      true,
    );
  });

  it.each([
    ["la quantité", { quantity: 5 }],
    ["la valeur", { value: 4_000 }],
    ["le motif", { reasonCode: "goodwill" }],
    ["le texte du motif", { reasonNote: "mouillés" }],
  ])("%s compte", (_case, overrides) => {
    expect(sameGestures([said()], [said(overrides)])).toBe(false);
  });

  it("deux fois le même geste n'est pas une fois", () => {
    expect(sameGestures([said(), said()], [said(), said({ quantity: 5 })])).toBe(false);
  });
});

describe("les compléments ramenés", () => {
  it("🔴 rendent leurs articles et recopient leurs gestes ; les mêmes s'additionnent", () => {
    const first = movableOrder();
    const second = movableOrder({ orderId: "ord_790", orderNumber: "ORD-790" });
    const orders = [first, second];

    expect(broughtBackOf(orders)).toEqual([{ sku: "CRO", quantity: 6 }]);
    expect(mergedGesturesOf([], orders.flatMap(recopiedGesturesOf))).toEqual([
      {
        sku: "CRO",
        quantity: 6,
        mode: "offered",
        value: null,
        reasonCode: "damaged_goods",
        reasonNote: "",
      },
    ]);
  });

  it("un motif « Autre », dont la ligne ne garde pas le texte, dit d'où il vient", () => {
    const [line] = movableOrder().lines;
    if (line?.gesture == null) {
      throw new Error("La ligne de la fixture porte un geste.");
    }
    const gesture = { ...line.gesture, reasonCode: "other" };

    expect(recopiedGesturesOf(movableOrder({ lines: [{ ...line, gesture }] }))).toMatchObject([
      { reasonCode: "other", reasonNote: "Repris de ORD-788" },
    ]);
  });
});

describe("ce que l'auteur a vu des gestes", () => {
  const moved = { orderId: "ord_788", orderNumber: "ORD-788", totalHtCents: 0, totalCents: 0 };

  it("🔴 sans geste ni complément, `seen` n'a aucun champ de plus : l'empreinte d'avant", () => {
    expect(gesturesSeenOf([], [], [])).toEqual({});
  });

  it("🔴 poser, retirer et ramener changent l'état ; garder, non", () => {
    expect(changesGestures(gesturesSeenOf([], [departingGesture()], []))).toBe(true);
    expect(changesGestures(gesturesSeenOf([departingGesture()], [], []))).toBe(true);
    expect(changesGestures(gesturesSeenOf([], [], [moved]))).toBe(true);
    expect(changesGestures(gesturesSeenOf([departingGesture()], [departingGesture()], []))).toBe(
      false,
    );
    expect(changesGestures({})).toBe(false);
  });

  it("deux répartitions ne se confondent pas, même au même total", () => {
    const one = gesturesSeenOf([], [departingGesture({ quantity: 2 })], []);
    const two = gesturesSeenOf([], [halfPriceGesture({ quantity: 4 })], []);

    expect(sameGesturesSeen(one, one)).toBe(true);
    expect(sameGesturesSeen(one, two)).toBe(false);
    expect(sameGesturesSeen(one, {})).toBe(false);
    expect(
      sameGesturesSeen(
        { movedGestureOrders: [moved] },
        {
          movedGestureOrders: [{ ...moved, totalCents: 1 }],
        },
      ),
    ).toBe(false);
  });
});
