import type { BasketTier } from "@lfd/backoffice-contracts";

import { basketReportOf } from "../basket-report.js";
import {
  basketFamiliesOf,
  shareCents,
  type BasketFigureTally,
  type BasketProductTally,
} from "../basket-tallies.js";
import { basketTrendOf } from "../basket-trend.js";

const PERIODS = {
  current: { from: "2026-12-01", to: "2026-12-11" },
  previous: { from: "2026-11-01", to: "2026-11-11" },
};

function figure(
  span: number,
  tier: BasketTier | null,
  orders: number,
  goodsHtCents: number,
): BasketFigureTally {
  return { span, tier, orders, goodsHtCents, medianHtCents: 1_250.5 };
}

function line(
  span: number,
  sku: string,
  family: string | null,
  tier: BasketTier,
  goodsHtCents: number,
): BasketProductTally {
  return { span, sku, name: sku, familyId: family, familyName: family, tier, goodsHtCents };
}

describe("shareCents", () => {
  it("rend des parts entières dont la somme est le montant", () => {
    expect(shareCents(100, [1, 1, 1])).toEqual([34, 33, 33]);
    expect(shareCents(10, [0.5, 0, 1.5])).toEqual([3, 0, 7]);
  });

  it("ne partage rien entre des poids nuls, ni sans poids", () => {
    expect(shareCents(100, [0, 0])).toEqual([0, 0]);
    expect(shareCents(0, [])).toEqual([]);
  });
});

describe("basketFamiliesOf", () => {
  it("range les familles par montant, et nomme ce qui n'est pas au catalogue", () => {
    expect(
      basketFamiliesOf([
        line(0, "A", "Pains", "under_20", 100),
        line(1, "B", null, "under_20", 150),
        line(1, "C", "Pains", "from_20", 100),
      ]),
    ).toEqual([
      { familyId: "Pains", name: "Pains" },
      { familyId: null, name: "Hors catalogue" },
    ]);
  });
});

describe("basketReportOf", () => {
  const figures = [
    figure(0, null, 3, 10_000),
    figure(0, "under_20", 2, 3_000),
    figure(0, "from_50", 1, 7_000),
    figure(1, null, 1, 1_000),
  ];
  const lines = [
    line(0, "PAIN", "Pains", "under_20", 3_000),
    line(0, "PAIN", "Pains", "from_50", 1_000),
    line(0, "TARTE", "Pâtisseries", "from_50", 6_000),
    line(1, "PAIN", "Pains", "under_20", 1_000),
  ];
  const view = basketReportOf("month", PERIODS, figures, lines);

  it("les flux additionnés redonnent le panier moyen, au centime", () => {
    expect(view.current).toMatchObject({ orders: 3, averageHtCents: 3_333, medianHtCents: 1_251 });
    expect(view.current.flows).toEqual([
      { familyId: "Pâtisseries", tier: "from_50", averageHtCents: 2_000 },
      { familyId: "Pains", tier: "under_20", averageHtCents: 1_000 },
      { familyId: "Pains", tier: "from_50", averageHtCents: 333 },
    ]);
    expect(view.current.flows.reduce((sum, flow) => sum + flow.averageHtCents, 0)).toBe(3_333);
  });

  it("compare l'apport de chaque article à celui d'avant, par commande et non en CA", () => {
    expect(
      view.products.map((row) => [row.sku, row.averageHtCents, row.previousAverageHtCents]),
    ).toEqual([
      ["TARTE", 2_000, 0],
      ["PAIN", 1_333, 1_000],
    ]);
  });

  it("sans commande, il n'y a pas de panier — pas un panier à zéro", () => {
    const empty = basketReportOf("month", PERIODS, [], []);
    expect(empty.current).toEqual({
      ...PERIODS.current,
      orders: 0,
      averageHtCents: null,
      medianHtCents: null,
      flows: [],
    });
    expect(empty.products).toEqual([]);
  });
});

describe("basketTrendOf", () => {
  it("garde la place d'une semaine sans commande, et chaque famille à son rang", () => {
    const spans = [
      { from: "2026-11-23", to: "2026-11-29" },
      { from: "2026-11-30", to: "2026-12-06" },
      { from: "2026-12-07", to: "2026-12-11" },
    ];
    const view = basketTrendOf(
      "week",
      spans,
      [figure(0, null, 2, 5_001), figure(0, "from_20", 2, 5_001), figure(2, null, 1, 900)],
      [
        { span: 0, familyId: "p", familyName: "Pains", goodsHtCents: 5_001 },
        { span: 2, familyId: "b", familyName: "Boissons", goodsHtCents: 900 },
      ],
    );
    expect(view.families.map((family) => family.name)).toEqual(["Pains", "Boissons"]);
    expect(view.points.map((point) => point.averageHtCents)).toEqual([2_501, null, 900]);
    expect(
      view.points.map((point) => point.families.map((family) => family.averageHtCents)),
    ).toEqual([
      [2_501, 0],
      [0, 0],
      [0, 900],
    ]);
    expect(view.points[0]?.tiers).toEqual({ under_20: 0, from_20: 2, from_50: 0, from_100: 0 });
  });
});
