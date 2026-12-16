import { KnownArticles } from "../../../../catalogue/channels/__tests__/known-articles.js";
import type { CountSnapshot } from "../../../count/domain/entities/count-state.js";
import { StockCount } from "../../../count/domain/entities/stock-count.js";
import { StockCountRepository } from "../../../count/domain/ports/stock-count.repository.js";
import { CountOpener } from "../../../count/application/count-opener.js";
import { RaiseStockDoubtHandler } from "../../../doubt/application/raise-stock-doubt.js";
import { UnknownDoubtSkuError } from "../../../doubt/domain/errors/doubt-errors.js";
import { statementWorld } from "../../../surplus/application/__tests__/statement-doubles.js";
import {
  CycleCountOutsideWarehouseError,
  NothingToCountError,
} from "../../domain/errors/cycle-count-errors.js";
import { CycleCountBoard } from "../cycle-count-board.js";
import { GetCountCadenceHandler } from "../get-count-cadence.js";
import { GetCycleCountListHandler, GetCycleCountListQuery } from "../get-cycle-count-list.js";
import { OpenCycleCountCommand, OpenCycleCountHandler } from "../open-cycle-count.js";
import { SetCountCadenceCommand, SetCountCadenceHandler } from "../set-count-cadence.js";
import {
  InMemoryCadence,
  InMemoryDoubts,
  InMemoryLastCounts,
  RecordingGestureLock,
  SettableSalesCosts,
  SettableScopes,
} from "./cycle-count-doubles.js";
import { InMemoryVirtualKits } from "../../../channels/__tests__/in-memory-virtual-kits.js";

/** Ouvrir un inventaire le rend visible aux suivants, comme la requête des inventaires ouverts. */
class CountsSeenAsOpen extends StockCountRepository {
  readonly rows = new Map<string, CountSnapshot>();

  constructor(private readonly open: SettableScopes) {
    super();
  }

  load(id: string): Promise<StockCount | null> {
    const row = this.rows.get(id);
    return Promise.resolve(row === undefined ? null : StockCount.rehydrate(row));
  }

  save(count: StockCount): Promise<void> {
    this.rows.set(count.id, count.toPersistence());
    this.open.scopes.push(count.scope);
    return Promise.resolve();
  }
}

function world() {
  const stock = statementWorld();
  const { locations, shelves, variants, journal, uow, clock, ids, intents } = stock;
  for (const [sku, onHand] of [
    ["TEE", 10],
    ["CAP", 4],
    ["MUG", 2],
  ] as const) {
    shelves.put("w-gen", sku, [{ locationId: "w", onHand, picked: 0 }]);
  }
  const [doubts, lastCounts, cadences] = [
    new InMemoryDoubts(),
    new InMemoryLastCounts(),
    new InMemoryCadence(),
  ];
  const [scopes, sales, lock] = [
    new SettableScopes(),
    new SettableSalesCosts(),
    new RecordingGestureLock(),
  ];
  const counts = new CountsSeenAsOpen(scopes);
  const board = new CycleCountBoard(
    ...([locations, shelves, lastCounts, doubts, scopes, cadences, sales, clock] as const),
  );
  const opener = new CountOpener(
    ...([counts, locations, shelves, variants, stock.numbering, journal, ids, clock] as const),
    new InMemoryVirtualKits(),
  );
  const open = new OpenCycleCountHandler(board, opener, lock, uow, intents);
  return {
    ...{ ...stock, doubts, lastCounts, cadences, scopes, sales, lock, counts },
    list: (limit = 30) =>
      new GetCycleCountListHandler(board, new KnownArticles("TEE")).execute(
        new GetCycleCountListQuery("w", limit),
      ),
    open: (skus: readonly string[], key: string, warehouseId = "w") =>
      open.execute(new OpenCycleCountCommand({ warehouseId, skus }, "ana", key)),
    doubt: new RaiseStockDoubtHandler(
      ...([doubts, locations, shelves, variants, stock.values, journal, uow, ids, clock] as const),
      new InMemoryVirtualKits(),
    ),
    setCadence: new SetCountCadenceHandler(cadences, journal, uow),
  };
}

describe("la liste du jour", () => {
  it("met l'étagère vide en tête, classe par le coût des ventes d'un an, et nomme l'article", async () => {
    const w = world();
    w.sales.sell("TEE", 900n);
    w.sales.sell("CAP", 60n);
    w.lastCounts.rows.set("w|TEE", { sku: "TEE", countedAt: new Date(0), countId: "c" });
    w.clock.advanceMs(40 * 86_400_000);
    await w.doubt.execute({ locationId: "w", binId: "w-a1", sku: "MUG" });
    const view = await w.list();
    expect(view.lines).toMatchObject([
      { sku: "MUG", itemClass: "C", doubt: { binId: "w-a1", binCode: "A-1" }, article: null },
      { sku: "CAP", itemClass: "B", lastCountedOn: null, doubt: null },
      {
        ...{ sku: "TEE", itemClass: "A", pieces: 10, lastCountedOn: "1970-01-01" },
        ...{ dueOn: "1970-02-01", article: { productId: "p-TEE" } },
      },
    ]);
    expect(w.sales.asked).toEqual([{ from: "1969-02-10", to: "1970-02-10" }]);
  });

  it("se borne, et dit combien attendent en tout", async () => {
    const view = await world().list(1);
    expect(view.lines).toHaveLength(1);
    expect(view.dueCount).toBe(3);
  });

  it("un inventaire d'adresses n'en retire rien ; un inventaire d'articles, les siens", async () => {
    const w = world();
    w.scopes.scopes.push({ kind: "bins", binIds: ["w-gen"] });
    expect((await w.list()).dueCount).toBe(3);
    w.scopes.scopes.push({ kind: "items", skus: ["TEE"] });
    expect((await w.list()).lines.map(({ sku }) => sku)).toEqual(["CAP", "MUG"]);
  });
});

describe("ouvrir la liste du jour", () => {
  it("ouvre l'inventaire des seuls articles encore à compter, sous le verrou de l'entrepôt", async () => {
    const w = world();
    const id = await w.open(["TEE", "CAP"], "k1");
    expect(await w.open(["TEE", "CAP"], "k1")).toBe(id);
    expect(w.counts.rows.get(id)?.scope).toEqual({ kind: "items", skus: ["CAP", "TEE"] });
    const second = await w.open(["TEE", "MUG"], "k2");
    expect(w.counts.rows.get(second)?.scope).toEqual({ kind: "items", skus: ["MUG"] });
    await expect(w.open(["TEE"], "k3")).rejects.toThrow(NothingToCountError);
    expect(new Set(w.lock.held)).toEqual(new Set(["cycle_count.w"]));
  });

  it("refuse une boutique", async () => {
    await expect(world().open(["TEE"], "k", "s")).rejects.toThrow(CycleCountOutsideWarehouseError);
  });
});

describe("l'étagère vide", () => {
  it("un second signal rafraîchit le même doute, et verrouille la valeur de l'article", async () => {
    const w = world();
    await w.doubt.execute({ locationId: "w", binId: "w-gen", sku: "TEE" });
    w.clock.advanceMs(60_000);
    await w.doubt.execute({ locationId: "w", binId: "w-a1", sku: "TEE" });
    expect([...w.doubts.rows.values()]).toMatchObject([
      { binId: "w-a1", raisedAt: new Date(0), lastRaisedAt: new Date(60_000) },
    ]);
    expect(w.values.lockOrders).toEqual([["TEE"], ["TEE"]]);
    expect(w.journal.types()).toEqual([
      "folie_shop_stock.doubt_raised",
      "folie_shop_stock.doubt_raised",
    ]);
  });

  it("une faute de frappe est refusée", async () => {
    const typo = { locationId: "w", binId: "w-gen", sku: "FAUTE" };
    await expect(world().doubt.execute(typo)).rejects.toThrow(UnknownDoubtSkuError);
  });
});

describe("les fréquences", () => {
  it("celles d'origine, puis celles réglées ; redites, elles n'écrivent rien", async () => {
    const w = world();
    const get = new GetCountCadenceHandler(w.cadences);
    expect(await get.execute()).toEqual({ aMonths: 1, bMonths: 3, cMonths: 12 });
    const next = { aMonths: 2, bMonths: 4, cMonths: 6 };
    await w.setCadence.execute(new SetCountCadenceCommand(next));
    await w.setCadence.execute(new SetCountCadenceCommand(next));
    expect(await get.execute()).toEqual(next);
    expect(w.journal.types()).toEqual(["folie_shop_stock.count_cadence_set"]);
  });
});
