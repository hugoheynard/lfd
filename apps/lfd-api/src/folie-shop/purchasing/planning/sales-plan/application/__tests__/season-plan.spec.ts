import { addDays, instantToLocal } from "@lfd/contracts";

import { FixedClock } from "../../../../../../platform/time/fixed-clock.js";
import { Season } from "../../../season/domain/entities/season.js";
import {
  InMemorySeasons,
  PlannedCatalogue,
  SettableDrafted,
  SettableIncoming,
  SettableOnHand,
  SettableReceivedPieces,
  SettableSold,
} from "../../../shared/application/__tests__/planning-doubles.js";
import { SupplyPositions } from "../../../shared/application/supply-positions.js";
import { yearBefore } from "../../../shared/domain/shift-year.js";
import type { SizeWeight } from "../../domain/entities/size-curve.js";
import { SizeCurveReader } from "../../domain/ports/size-curves.js";
import { GetSalesPlanHandler, GetSalesPlanQuery } from "../get-sales-plan.js";
import { GetSellThroughHandler, GetSellThroughQuery } from "../get-sell-through.js";
import { SeasonPlanBoard } from "../season-plan-board.js";

const NOW = new Date(0);
const TODAY = instantToLocal(NOW).day;
const inDays = (days: number) => addDays(TODAY, days);

class SettableCurves extends SizeCurveReader {
  readonly curves = new Map<string, readonly SizeWeight[]>();

  all(): Promise<ReadonlyMap<string, readonly SizeWeight[]>> {
    return Promise.resolve(this.curves);
  }
}

function world() {
  const seasons = new InMemorySeasons();
  const catalogue = new PlannedCatalogue(
    ["tee", "new", "old"].flatMap((productId) =>
      ["S", "M"].map((sizeCode) => ({
        ...{ sku: `${productId}-${sizeCode}`, productId, categoryId: "tees", sizeCode },
      })),
    ),
  );
  const [sold, received, curves] = [
    new SettableSold(),
    new SettableReceivedPieces(),
    new SettableCurves(),
  ];
  const [onHand, incoming, drafted] = [
    new SettableOnHand(),
    new SettableIncoming(),
    new SettableDrafted(),
  ];
  const clock = new FixedClock(NOW);
  const positions = new SupplyPositions(onHand, incoming, drafted);
  const board = new SeasonPlanBoard(
    seasons.reader,
    catalogue.products,
    sold,
    curves,
    positions,
    clock,
  );
  const plan = () =>
    new GetSalesPlanHandler(seasons.reader, board).execute(new GetSalesPlanQuery("se-1"));
  const sellThrough = () =>
    new GetSellThroughHandler(seasons.reader, catalogue.products, sold, received, clock).execute(
      new GetSellThroughQuery("se-1"),
    );
  return { seasons, sold, received, curves, onHand, incoming, drafted, plan, sellThrough };
}

type World = ReturnType<typeof world>;

/** Une saison en vente depuis dix jours, avec ces produits. */
async function running(
  w: World,
  targets: Readonly<Record<string, number | null>>,
  referenceProductIds: readonly string[] = [],
) {
  const season = Season.declare({
    ...{ id: "se-1", code: "PE27", buyingFrom: inDays(-100), buyingTo: inDays(-20) },
    ...{ salesFrom: inDays(-10), salesTo: inDays(80) },
  });
  for (const [productId, targetPieces] of Object.entries(targets)) {
    season.setProduct({ productId, targetPieces, carryOver: false, referenceProductIds });
  }
  await w.seasons.save(season);
}

async function finished(w: World, productId: string) {
  const season = Season.declare({
    ...{ id: "se-0", code: "PE26", buyingFrom: inDays(-400), buyingTo: inDays(-380) },
    ...{ salesFrom: inDays(-375), salesTo: inDays(-285) },
  });
  const line = { targetPieces: null, carryOver: false, referenceProductIds: [] };
  season.setProduct({ ...line, productId });
  await w.seasons.save(season);
}

const held = (sku: string, kind: "warehouse" | "quarantine" | "transit", available: number) => ({
  ...{ sku, locationId: kind, locationName: kind, locationKind: kind },
  ...{ onHand: available, reserved: 0, available, computed: false },
});

describe("Le plan de ventes", () => {
  it("sur une base vide, dit ce qui manque plutôt que de répartir au hasard", async () => {
    const w = world();
    await running(w, { tee: 100, new: null });
    expect(
      (await w.plan()).products.map(({ productId, missing, lines }) => [productId, missing, lines]),
    ).toEqual([
      ["new", "target", []],
      ["tee", "size_curve", []],
    ]);
  });

  it("prend la courbe saisie tant qu'aucune saison n'a vendu, puis celle qu'on a observée", async () => {
    const w = world();
    await running(w, { tee: 100 });
    w.curves.curves.set("tees", [
      { sizeCode: "S", weight: 1 },
      { sizeCode: "M", weight: 1 },
    ]);
    expect((await w.plan()).products[0]).toMatchObject({
      curve: { source: "entered", observedPieces: null },
      lines: [{ planned: 50 }, { planned: 50 }],
    });
    await finished(w, "old");
    w.sold.rows.push(
      { sku: "old-S", day: inDays(-350), pieces: 1 },
      { sku: "old-M", day: inDays(-350), pieces: 3 },
    );
    expect((await w.plan()).products[0]).toMatchObject({
      curve: { source: "observed", observedPieces: 4 },
      lines: [{ planned: 25 }, { planned: 75 }],
    });
  });

  it("retire ce qu'on a, ce qui vient et ce qui est vendu ; ni l'abîmé, ni deux fois le transit", async () => {
    const w = world();
    await running(w, { tee: 100 });
    w.curves.curves.set("tees", [{ sizeCode: "S", weight: 1 }]);
    w.onHand.rows.push(
      held("tee-S", "warehouse", 20),
      held("tee-S", "quarantine", 7),
      held("tee-S", "transit", 5),
    );
    w.incoming.rows.push({
      ...{ sku: "tee-S", locationId: "shop", pieces: 5, expectedOn: TODAY },
      source: { kind: "transfer", id: "tr-1", reference: "TR-1" },
    });
    w.drafted.pieces.set("tee-S", 9);
    w.sold.rows.push(
      ...[
        { sku: "tee-S", day: inDays(-10), pieces: 4 },
        { sku: "tee-S", day: inDays(-11), pieces: 50 },
      ],
    );
    expect((await w.plan()).products[0]).toMatchObject({
      sizesWithoutWeight: ["M"],
      lines: [
        { planned: 100, available: 20, incoming: 5, sold: 4, need: 71, drafted: 9 },
        { planned: 0, need: 0 },
      ],
    });
  });

  it("une saison finie ne demande plus rien, même si le plan n'est pas vendu", async () => {
    const w = world();
    w.curves.curves.set("tees", [{ sizeCode: "S", weight: 1 }]);
    const over = Season.declare({
      ...{ id: "se-1", code: "PE26", buyingFrom: inDays(-200), buyingTo: inDays(-150) },
      ...{ salesFrom: inDays(-140), salesTo: inDays(-1) },
    });
    const line = { targetPieces: 100, carryOver: false, referenceProductIds: [] };
    over.setProduct({ ...line, productId: "tee" });
    await w.seasons.save(over);
    expect((await w.plan()).products[0]?.lines).toMatchObject([
      { planned: 100, need: 0 },
      { planned: 0, need: 0 },
    ]);
  });

  it("estime un produit neuf sur ses références, aux mêmes dates un an plus tôt", async () => {
    const w = world();
    await running(w, { new: null }, ["old", "tee"]);
    expect((await w.plan()).products[0]?.referenceEstimate).toMatchObject({ pieces: null });
    const from = yearBefore(inDays(-10));
    w.sold.rows.push(
      ...[
        { sku: "old-S", day: from, pieces: 30 },
        { sku: "tee-M", day: from, pieces: 11 },
        { sku: "old-S", day: addDays(from, -1), pieces: 500 },
      ],
    );
    expect((await w.plan()).products[0]?.referenceEstimate).toEqual({
      ...{ from, to: yearBefore(inDays(80)), pieces: 21 },
    });
  });
});

describe("L'écoulement d'une saison", () => {
  it("rien de reçu ni de vendu : des semaines, aucune part", async () => {
    const w = world();
    await running(w, { tee: null });
    const [tee] = (await w.sellThrough()).products;
    expect(tee).toMatchObject({ sold: 0, received: 0, permille: null });
    expect(tee?.weeks.every(({ permille }) => permille === null)).toBe(true);
  });

  it("compte le reçu depuis les achats, par produit et par taille, jusqu'à aujourd'hui", async () => {
    const w = world();
    await running(w, { tee: null });
    w.received.rows.push({ sku: "tee-S", day: inDays(-60), pieces: 40 });
    w.received.rows.push({ sku: "tee-S", day: inDays(-101), pieces: 1_000 });
    w.sold.rows.push({ sku: "tee-S", day: TODAY, pieces: 10 });
    const [tee] = (await w.sellThrough()).products;
    expect(tee).toMatchObject({ sold: 10, received: 40, permille: 250 });
    expect(tee?.sizes).toMatchObject([
      { sizeCode: "S", permille: 250 },
      { sizeCode: "M", received: 0, permille: null },
    ]);
    expect(tee?.weeks.at(-1)).toMatchObject({ soldToDate: 10, receivedToDate: 40 });
  });
});
