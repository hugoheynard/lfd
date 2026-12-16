import { instantToLocal } from "@lfd/contracts";

import {
  NOW,
  purchasingWorld,
} from "../../../../purchase-order/application/__tests__/purchasing-doubles.js";
import { PurchaseOrderDrafter } from "../../../../purchase-order/application/purchase-order-drafter.js";
import { SupplierPack } from "../../../../supplier-pack/domain/entities/supplier-pack.js";
import { declaredSupplier } from "../../../../supplier/domain/entities/__tests__/supplier-fixtures.js";
import type { SupplierSnapshot } from "../../../../supplier/domain/entities/supplier.js";
import {
  SupplierReader,
  type SupplierView,
} from "../../../../supplier/domain/ports/supplier.reader.js";
import {
  ListForecastsHandler,
  ListForecastsQuery,
} from "../../../forecast/application/list-forecasts.js";
import { SalesForecasts } from "../../../forecast/application/sales-forecasts.js";
import { PurchaseCoverageReader } from "../../../forecast/domain/ports/purchase-coverages.js";
import { SeasonPlanBoard } from "../../../sales-plan/application/season-plan-board.js";
import { SizeCurveReader } from "../../../sales-plan/domain/ports/size-curves.js";
import { declaredSeason, line } from "../../../season/domain/entities/__tests__/season-fixtures.js";
import {
  InMemorySeasons,
  PlannedCatalogue,
  SettableDrafted,
  SettableIncoming,
  SettableOnHand,
  SettableSold,
  SettableWeeklySales,
} from "../../../shared/application/__tests__/planning-doubles.js";
import { SupplyPositions } from "../../../shared/application/supply-positions.js";
import { finishedWeeks } from "../../../shared/domain/iso-week.js";
import { NothingToBuyError } from "../../domain/errors/proposal-errors.js";
import { PlanningLock } from "../../domain/ports/planning-lock.js";
import {
  SourcingReader,
  type LastOrderPlace,
  type PackOffer,
} from "../../domain/ports/sourcing.reader.js";
import {
  DraftPurchaseProposalCommand,
  DraftPurchaseProposalHandler,
} from "../draft-purchase-proposal.js";
import { GetPurchaseProposalHandler, GetPurchaseProposalQuery } from "../get-purchase-proposal.js";
import { PurchaseNeedsBoard } from "../purchase-needs.js";
import { InMemoryVirtualKits } from "../../../../../stock/channels/__tests__/in-memory-virtual-kits.js";

const MONDAYS = finishedWeeks(instantToLocal(NOW).day, 53);

class ActiveSuppliers extends SupplierReader {
  constructor(private readonly rows: ReadonlyMap<string, SupplierSnapshot>) {
    super();
  }

  list(): Promise<readonly SupplierView[]> {
    return Promise.resolve([...this.rows.values()].filter(({ status }) => status === "active"));
  }

  one(id: string): Promise<SupplierView | null> {
    return Promise.resolve(this.rows.get(id) ?? null);
  }
}

class SettableSourcing extends SourcingReader {
  readonly last = new Map<string, LastOrderPlace>();
  readonly packs: PackOffer[] = [];

  lastOrdersOf(): Promise<ReadonlyMap<string, LastOrderPlace>> {
    return Promise.resolve(this.last);
  }

  packsWith(skus: readonly string[]): Promise<readonly PackOffer[]> {
    return Promise.resolve(
      this.packs.filter(({ lines }) => lines.some(({ sku }) => skus.includes(sku))),
    );
  }
}

class SettableCoverages extends PurchaseCoverageReader {
  readonly weeks = new Map<string, number>();

  all(): Promise<ReadonlyMap<string, number>> {
    return Promise.resolve(this.weeks);
  }
}

class OneCurve extends SizeCurveReader {
  all() {
    return Promise.resolve(new Map([["tees", [{ sizeCode: "M", weight: 1 }]]]));
  }
}

class HeldLock extends PlanningLock {
  holds = 0;

  hold(): Promise<void> {
    this.holds += 1;
    return Promise.resolve();
  }
}

function world() {
  const w = purchasingWorld();
  const kits = new InMemoryVirtualKits();
  w.suppliers.seed(declaredSupplier());
  w.warehouses.names.set("wh-1", "Lyon");
  for (const sku of ["MUG", "TEE-M"]) {
    w.catalogue.active.add(sku);
  }
  const catalogue = new PlannedCatalogue([
    { sku: "MUG", productId: "mug", categoryId: "mugs" },
    { sku: "TEE-M", productId: "tee", categoryId: "tees", sizeCode: "M" },
  ]);
  const [sales, coverages, seasons] = [
    new SettableWeeklySales(),
    new SettableCoverages(),
    new InMemorySeasons(),
  ];
  const [onHand, incoming, drafted] = [
    new SettableOnHand(),
    new SettableIncoming(),
    new SettableDrafted(),
  ];
  const [sourcing, lock] = [new SettableSourcing(), new HeldLock()];
  const positions = new SupplyPositions(onHand, incoming, drafted);
  const forecasts = new SalesForecasts(
    catalogue.variants,
    catalogue.classifications,
    sales,
    w.clock,
  );
  const plans = new SeasonPlanBoard(
    seasons.reader,
    catalogue.products,
    new SettableSold(),
    new OneCurve(),
    positions,
    w.clock,
  );
  const board = new PurchaseNeedsBoard(
    forecasts,
    coverages,
    seasons.reader,
    plans,
    positions,
    sourcing,
    new ActiveSuppliers(w.suppliers.rows),
    w.warehouses,
    catalogue.classifications,
    kits,
  );
  const read = (seasonId: string | null = null) =>
    new GetPurchaseProposalHandler(board, catalogue.classifications).execute(
      new GetPurchaseProposalQuery(seasonId),
    );
  const drafter = new PurchaseOrderDrafter(
    w.orders,
    w.suppliers,
    w.numbering,
    w.journal,
    w.ids,
    w.clock,
  );
  const draft = (seasonId: string | null, skus: readonly string[], key = "k-1") =>
    new DraftPurchaseProposalHandler(
      board,
      w.suppliers,
      w.packs,
      w.seasons,
      w.catalogue,
      drafter,
      lock,
      w.uow,
      w.ids,
      w.intents,
    ).execute(
      new DraftPurchaseProposalCommand(
        { seasonId, supplierId: "sup-1", warehouseId: "wh-1", skus },
        "staff-1",
        key,
      ),
    );
  const list = () =>
    new ListForecastsHandler(forecasts, onHand).execute(
      new ListForecastsQuery(null, { offset: 0, limit: 50 }),
    );
  const ports = { catalogue, sales, coverages, seasons, onHand, drafted, sourcing, lock };
  return { ...w, ...ports, kits, orderSeasons: w.seasons, read, draft, list };
}

type World = ReturnType<typeof world>;

/** Des mugs en boutique : `perWeek` par semaine sur les `weeks` dernières, en rupture avant. */
const sells = (w: World, perWeek: number, weeks: number, locationId = "shop-1") =>
  w.sales.rows.push({
    ...{ sku: "MUG", locationId, locationName: locationId, locationKind: "shop" },
    weeks: MONDAYS.map((monday, index) => {
      const onShelf = index >= MONDAYS.length - weeks;
      return { monday, sold: onShelf ? perWeek : 0, stockedOut: !onShelf };
    }),
  });

async function pack(w: World, sku: string, pieces: number): Promise<void> {
  const declared = SupplierPack.declare({
    ...{ id: `pk-${sku}`, supplier: declaredSupplier(), reference: `${sku}-${String(pieces)}` },
    ...{ barcode: null, lines: [{ sku, pieces }], standings: new Map([[sku, { active: true }]]) },
  });
  await w.packs.save(declared);
  w.sourcing.packs.push({
    ...{ packId: declared.id, supplierId: "sup-1", reference: declared.reference },
    lines: declared.lines,
  });
}

describe("Les prévisions", () => {
  it("sur une base vide : chaque article y est, sans chiffre", async () => {
    const { articles, total } = await world().list();
    expect(total).toBe(2);
    expect(
      articles.map(({ piecesPerWeek, reliability }) => [piecesPerWeek, reliability.level]),
    ).toEqual([
      [null, "none"],
      [null, "none"],
    ]);
  });

  it("deux semaines de ventes donnent une vitesse, et disent qu'elles ne sont que deux", async () => {
    const w = world();
    sells(w, 6, 2);
    w.onHand.rows.push({
      ...{ sku: "MUG", locationId: "shop-1", locationName: "shop-1", locationKind: "shop" },
      ...{ onHand: 15, reserved: 0, available: 15, computed: false },
    });
    const [mug] = (await w.list()).articles;
    expect(mug).toMatchObject({
      ...{ sku: "MUG", piecesPerWeek: 6, seasonalityLearned: false },
      reliability: { level: "weak", note: "2 semaines de ventes seulement." },
      locations: [{ available: 15, coverageWeeks: 2.5 }],
    });
  });
});

describe("La proposition de commande", () => {
  it("sur une base vide, ne propose rien et dit ce qui manque", async () => {
    const view = await world().read();
    expect(view.orders).toEqual([]);
    expect(view.undeterminedArticles.map(({ sku, missing }) => [sku, missing])).toEqual([
      ["MUG", ["history", "coverage"]],
      ["TEE-M", ["history", "coverage"]],
    ]);
  });

  it("vitesse × (délais + couverture) − ce qu'on a, au carton, avec l'arrondi montré", async () => {
    const w = world();
    sells(w, 3, 12);
    w.coverages.weeks.set("mugs", 4);
    w.drafted.pieces.set("MUG", 2);
    await pack(w, "MUG", 12);
    const { orders } = await w.read();
    // 3 × (70 jours + 4 semaines) = 42, moins 2 déjà en brouillon.
    expect(orders).toMatchObject([
      {
        ...{ supplier: { id: "sup-1", leadDays: 70 }, warehouse: { id: "wh-1" } },
        packs: [{ packId: "pk-MUG", packCount: 4, pieces: 48 }],
        lines: [
          {
            ...{ sku: "MUG", need: 40, orderedPieces: 48, roundingPieces: 8 },
            ...{
              basis: { demand: 42, drafted: 2, seasonality: 1 },
              reliability: { level: "good" },
            },
          },
        ],
      },
    ]);
  });

  it("sans fournisseur connu, propose la couverture seule et le dit", async () => {
    const w = world();
    sells(w, 3, 12);
    w.coverages.weeks.set("mugs", 4);
    const { orders } = await w.read();
    expect(orders).toMatchObject([
      { supplier: null, packs: [], lines: [{ need: 12, basis: { leadDays: null } }] },
    ]);
  });

  it("un kit virtuel ne se propose pas, ni seul, ni par un carton qui le contient", async () => {
    const w = world();
    sells(w, 3, 12);
    w.coverages.weeks.set("mugs", 4);
    await pack(w, "MUG", 12);
    w.kits.declare("MUG", { "TEE-M": 1 });
    const { orders, undeterminedArticles } = await w.read();
    expect(orders).toEqual([]);
    expect(undeterminedArticles.map(({ sku }) => sku)).toEqual(["TEE-M"]);
  });

  it("additionne les points de vente", async () => {
    const w = world();
    sells(w, 3, 12);
    sells(w, 2, 12, "shop-2");
    w.coverages.weeks.set("mugs", 4);
    expect((await w.read()).orders[0]?.lines[0]).toMatchObject({ need: 20 });
  });

  it("un produit de saison suit son plan, jamais sa vitesse ; un permanent, l'inverse", async () => {
    const w = world();
    sells(w, 3, 12);
    w.coverages.weeks.set("mugs", 4);
    const season = declaredSeason();
    season.setProduct(line("tee", 30));
    season.setProduct(line("mug", 500, true));
    await w.seasons.save(season);
    const skusOf = (view: Awaited<ReturnType<typeof w.read>>) =>
      view.orders.flatMap(({ lines }) => lines.map(({ sku, need }) => [sku, need]));
    expect(skusOf(await w.read("se-1"))).toEqual([["TEE-M", 30]]);
    expect(skusOf(await w.read())).toEqual([["MUG", 12]]);
    season.setProduct(line("mug", 500));
    await w.seasons.save(season);
    expect(skusOf(await w.read())).toEqual([]);
  });

  it("met la proposition en brouillon, aux cartons et au délai du fournisseur choisi", async () => {
    const w = world();
    sells(w, 3, 12);
    w.coverages.weeks.set("mugs", 4);
    await pack(w, "MUG", 12);
    const id = await w.draft(null, ["MUG"]);
    expect(await w.draft(null, ["MUG"])).toBe(id);
    expect([w.orders.rows.size, w.lock.holds]).toEqual([1, 1]);
    expect(w.orders.rows.get(id)).toMatchObject({
      ...{ status: "draft", supplierId: "sup-1", seasonId: null },
      lines: [{ packId: "pk-MUG", packCount: 4, unitPriceMinor: null, items: [{ pieces: 48 }] }],
    });
    expect(w.journal.facts.map(({ type }) => type)).toEqual([
      "folie_shop_purchase_order.drafted",
      "folie_shop_purchase_order.line_added",
    ]);
  });

  it("un brouillon de saison porte sa saison", async () => {
    const w = world();
    const season = declaredSeason();
    season.setProduct(line("tee", 30));
    await w.seasons.save(season);
    w.orderSeasons.codes.set("se-1", "PE27");
    const id = await w.draft("se-1", ["TEE-M"]);
    expect(w.orders.rows.get(id)).toMatchObject({
      seasonId: "se-1",
      lines: [{ packId: null, items: [{ sku: "TEE-M", pieces: 30 }] }],
    });
  });

  it("refuse quand un autre brouillon couvre déjà tout, ou quand l'article n'est pas à commander", async () => {
    const w = world();
    sells(w, 3, 12);
    w.coverages.weeks.set("mugs", 4);
    await expect(w.draft(null, ["TEE-M"])).rejects.toThrow(NothingToBuyError);
    w.drafted.pieces.set("MUG", 42);
    await expect(w.draft(null, ["MUG"], "k-2")).rejects.toThrow(NothingToBuyError);
    expect(w.orders.rows.size).toBe(0);
  });
});
