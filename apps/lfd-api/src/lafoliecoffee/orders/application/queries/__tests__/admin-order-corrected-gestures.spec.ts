import type { PastGestureSupplement } from "../../../supplement/domain/ports/gesture-supplement-history.reader.js";
import { correctionRecord } from "../../../supplement/application/__tests__/adjustment-reading-doubles.js";
import { correctedArticlesOf } from "../admin-order-adjustments-view.js";

// Des instants comparés entre eux seulement, jamais à l'horloge.
const FIRST = new Date("2026-11-30T10:00:00.000Z");
const MOVED = new Date("2026-12-01T10:00:00.000Z");
const LATER = new Date("2026-12-02T10:00:00.000Z");

const LINE = {
  sku: "SAND",
  productName: "Pain sandwich",
  quantity: 50,
  saleUnit: "piece",
} as const;

function supplement(movedToNoteAt: Date | null): PastGestureSupplement {
  return {
    originOrderId: "origin",
    supplementOrderId: "supp",
    supplementOrderNumber: "ORD-792",
    recordedAt: FIRST,
    articles: [{ sku: "SAND", quantity: 6, saleUnit: "piece" }],
    movedToNoteAt,
  };
}

function gesturesSaid(recordedAt: Date, movedToNoteAt: Date | null) {
  const correction = correctionRecord({ recordedAt, departing: [{ sku: "SAND", quantity: 44 }] });
  return correctedArticlesOf(correction, [LINE], [supplement(movedToNoteAt)])[0]?.gestures;
}

describe("correctedArticlesOf — les gestes", () => {
  it("les gestes que le bon porte, par rang et motif en toutes lettres, même tout livré", () => {
    const prices = { chainUnitMillicents: 95_200, unitPriceMillicents: 0 };
    const correction = correctionRecord({
      departing: [{ sku: "SAND", quantity: 50 }],
      gestures: [
        {
          ...prices,
          rank: 2,
          sku: "SAND",
          quantity: 10,
          mode: "percent",
          value: 5_000,
          reasonCode: "other",
          reasonNote: " coins ",
        },
        {
          ...prices,
          rank: 1,
          sku: "SAND",
          quantity: 10,
          mode: "offered",
          value: null,
          reasonCode: "damaged_goods",
          reasonNote: "",
        },
      ],
    });

    expect(correctedArticlesOf(correction, [LINE])).toEqual([
      {
        sku: "SAND",
        productName: "Pain sandwich",
        saleUnit: "piece",
        ordered: 50,
        delivered: 50,
        noteGestures: [
          { quantity: 10, mode: "offered", value: null, reason: "Article abîmé" },
          { quantity: 10, mode: "percent", value: 5_000, reason: "Autre — coins" },
        ],
      },
    ]);
  });

  it("une correction qui livre tout, sans geste, n'a rien changé", () => {
    const correction = correctionRecord({ departing: [{ sku: "SAND", quantity: 50 }] });
    expect(correctedArticlesOf(correction, [LINE])).toEqual([]);
  });

  it("la correction d'avant la reprise dit où étaient les articles, et qu'ils sont revenus", () => {
    const held = { orderId: "supp", orderNumber: "ORD-792", quantity: 6 };
    expect(gesturesSaid(FIRST, null)).toEqual([held]);
    expect(gesturesSaid(FIRST, MOVED)).toEqual([{ ...held, movedToNote: true }]);
  });

  it("un manque corrigé après la reprise est un manque, pas un geste", () => {
    expect(gesturesSaid(MOVED, MOVED)).toBeUndefined();
    expect(gesturesSaid(LATER, MOVED)).toBeUndefined();
  });
});
