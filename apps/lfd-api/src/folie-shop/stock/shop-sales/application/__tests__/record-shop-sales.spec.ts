import { FixedClock } from "../../../../../platform/time/fixed-clock.js";
import {
  preparedTransfer,
  statementWorld,
} from "../../../surplus/application/__tests__/statement-doubles.js";
import type { ShopSales, ShopSalesSnapshot } from "../../domain/entities/shop-sales.js";
import { FutureSalesDayError, UnknownSoldSkuError } from "../../domain/errors/shop-sales-errors.js";
import { ShopSalesRepository } from "../../domain/ports/shop-sales.repository.js";
import { RecordShopSalesHandler } from "../record-shop-sales.js";
import { SalesDiscrepancies } from "../sales-discrepancies.js";
import { SalesSettlement } from "../sales-settlement.js";
import { InMemoryVirtualKits } from "../../../channels/__tests__/in-memory-virtual-kits.js";

class InMemoryShopSales extends ShopSalesRepository {
  readonly rows = new Map<string, ShopSalesSnapshot>();

  add(sales: ShopSales): Promise<void> {
    this.rows.set(sales.id, sales.toPersistence());
    return Promise.resolve();
  }
}

/** Le jour de Paris de l'horloge figée du monde doublé. */
const CLOCK_DAY = "1970-01-01";

/** @param now l'instant que le geste lit, quand le jour de Paris est le sujet du test. */
function world(now: Date | null = null) {
  const stock = statementWorld();
  stock.reservations.stock("s", "TEE", 5);
  stock.shelves.put("s-gen", "TEE", [{ locationId: "s", onHand: 5, picked: 0 }]);
  const sales = new InMemoryShopSales();
  const { locations, variants, shelves, surplus, values, postings, bell, discrepancies } = stock;
  const { journal, uow, ids, clock, intents } = stock;
  const kits = new InMemoryVirtualKits();
  const handler = new RecordShopSalesHandler(
    ...([sales, locations, variants] as const),
    new SalesSettlement(shelves, surplus, values, postings, bell),
    new SalesDiscrepancies(discrepancies, journal, ids),
    ...([journal, uow, ids, now === null ? clock : new FixedClock(now), intents] as const),
    kits,
  );
  const record = (lines: Readonly<Record<string, number>>, intentKey = "k", soldOn = CLOCK_DAY) =>
    handler.execute({
      payload: {
        ...{ locationId: "s", soldOn, supplement: false },
        lines: Object.entries(lines).map(([sku, quantity]) => ({ sku, quantity })),
      },
      staffUserId: "ana",
      intentKey,
    });
  return { ...stock, sales, record, kits };
}

describe("saisir les ventes d'une boutique", () => {
  it("sort au plus le physique, et l'excédent ouvre un écart, que la vente suivante augmente", async () => {
    const { record, postings, discrepancies, journal, sales } = world();
    const first = await record({ TEE: 7, CAP: 1 });
    expect(postings.posted[0]?.lines).toMatchObject([{ itemRef: "TEE", quantity: 5 }]);
    expect(sales.rows.get(first)?.lines).toMatchObject([{ missing: 2 }, { missing: 1 }]);
    await record({ CAP: 4 }, "k2");
    expect(postings.posted).toHaveLength(1);
    const open = await discrepancies.openAt("s");
    expect(new Map(open.map((one) => [one.sku, one.pieces]))).toEqual(
      new Map([
        ["TEE", 2],
        ["CAP", 5],
      ]),
    );
    expect(journal.types()).toEqual([
      "folie_shop_stock_discrepancy.opened",
      "folie_shop_stock_discrepancy.opened",
      "folie_shop_shop_sales.recorded",
      "folie_shop_stock_discrepancy.increased",
      "folie_shop_shop_sales.recorded",
    ]);
  });

  it("un kit virtuel vendu sort ses composants, un mouvement chacun, et garde son SKU", async () => {
    const { record, postings, sales, discrepancies, journal, kits } = world();
    kits.declare("CAP", { MUG: 1, TEE: 2 });
    const id = await record({ CAP: 2 });
    expect(postings.posted[0]?.lines).toMatchObject([
      { itemRef: "TEE", quantity: 4, reason: "shop_sales" },
    ]);
    expect(sales.rows.get(id)?.lines).toMatchObject([
      {
        ...{ sku: "CAP", quantity: 2, posted: 0, missing: 2 },
        components: [
          { sku: "MUG", posted: 0, missing: 2 },
          { sku: "TEE", posted: 4, missing: 0 },
        ],
      },
    ]);
    const open = await discrepancies.openAt("s");
    expect(open.map((one) => [one.sku, one.pieces])).toEqual([["MUG", 2]]);
    expect(journal.facts.at(-1)?.payload).toMatchObject({
      lines: [{ sku: "CAP", missingPieces: 2, components: [{ sku: "MUG" }, { sku: "TEE" }] }],
    });
  });

  it("une fois par intention", async () => {
    const { record, sales } = world();
    const id = await record({ TEE: 1 });
    expect(await record({ TEE: 1 })).toBe(id);
    expect(sales.rows.size).toBe(1);
  });

  it("relâche la promesse que le reste ne tient plus, et la nomme", async () => {
    const { record, prepare, promise, sales, transfers, notifier } = world();
    prepare(preparedTransfer("t1", "TR-2000-0001"));
    promise({ type: "transfer", id: "t1" }, "s", "TEE", 3);
    const id = await record({ TEE: 3 });
    expect(sales.rows.get(id)?.releasedHolders).toEqual(["TR-2000-0001"]);
    expect(transfers.rows.get("t1")?.status).toBe("draft");
    expect(notifier.notices[0]?.body).toContain("Les ventes de « Boutique »");
  });

  it("refuse un SKU que le catalogue ignore, et n'enregistre rien du lot", async () => {
    const { record, sales, postings } = world();
    await expect(record({ TEE: 1, FAUTE: 1 })).rejects.toThrow(UnknownSoldSkuError);
    expect(sales.rows.size).toBe(0);
    expect(postings.posted).toEqual([]);
  });
});

describe("le jour d'une saisie est celui de Paris", () => {
  const minute = 60_000;

  it("en hiver, une demi-heure avant minuit UTC, c'est déjà le jour suivant à Paris", async () => {
    // 23 h 30 UTC, l'heure d'hiver : 0 h 30 le lendemain à Paris.
    const { record } = world(new Date(-30 * minute));
    await expect(record({ TEE: 1 }, "k1", "1970-01-01")).resolves.toBeDefined();
    await expect(record({ TEE: 1 }, "k2", "1970-01-02")).rejects.toBeInstanceOf(
      FutureSalesDayError,
    );
  });

  it("en été, 22 h 30 UTC est déjà le lendemain ; 21 h 30 ne l'est pas encore", async () => {
    // Pas de comparaison à l'horloge murale : l'instant est celui de l'horloge figée du geste.
    const afterMidnight = world(new Date(Date.UTC(2000, 5, 30, 22, 30)));
    await expect(afterMidnight.record({ TEE: 1 }, "k1", "2000-07-01")).resolves.toBeDefined();
    await expect(afterMidnight.record({ TEE: 1 }, "k2", "2000-07-02")).rejects.toBeInstanceOf(
      FutureSalesDayError,
    );

    const beforeMidnight = world(new Date(Date.UTC(2000, 5, 30, 21, 30)));
    await expect(beforeMidnight.record({ TEE: 1 }, "k3", "2000-07-01")).rejects.toBeInstanceOf(
      FutureSalesDayError,
    );
    await expect(beforeMidnight.record({ TEE: 1 }, "k4", "2000-06-30")).resolves.toBeDefined();
  });

  it("un jour à venir est refusé sans rien écrire, ni tracer", async () => {
    const { record, sales, postings, journal, discrepancies } = world();
    await expect(record({ TEE: 99 }, "k", "1970-01-02")).rejects.toBeInstanceOf(
      FutureSalesDayError,
    );
    expect(sales.rows.size).toBe(0);
    expect(postings.posted).toEqual([]);
    expect(journal.types()).toEqual([]);
    expect(await discrepancies.openAt("s")).toEqual([]);
  });
});

describe("des ventes qui dépassent ce que le système croyait présent", () => {
  it("un lot servi en entier n'ouvre aucun écart", async () => {
    const { record, discrepancies, journal } = world();
    await record({ TEE: 5 });
    expect(await discrepancies.openAt("s")).toEqual([]);
    expect(journal.types()).toEqual(["folie_shop_shop_sales.recorded"]);
  });

  it("au-delà du physique, chaque promesse part en entière, la plus récente d'abord", async () => {
    const { record, prepare, promise, sales, reservations, transfers, discrepancies } = world();
    prepare(preparedTransfer("t1", "TR-2000-0001"));
    promise({ type: "transfer", id: "t1" }, "s", "TEE", 3);
    promise({ type: "cart", id: "c" }, "s", "TEE", 2);
    const id = await record({ TEE: 7 });
    expect(sales.rows.get(id)).toMatchObject({
      lines: [{ posted: 5, missing: 2 }],
      releasedHolders: ["« cart c »", "TR-2000-0001"],
    });
    expect(reservations.reservedAt("s", "TEE")).toBe(0);
    expect(transfers.rows.get("t1")?.status).toBe("draft");
    expect((await discrepancies.openAt("s")).map((one) => one.pieces)).toEqual([2]);
  });

  it("de quoi tenir la promesse : personne ne la perd ; une pièce de moins, elle part", async () => {
    // Cinq pièces, trois promises : vendre deux laisse juste de quoi tenir, vendre trois non.
    const enough = world();
    enough.promise({ type: "cart", id: "c" }, "s", "TEE", 3);
    const kept = await enough.record({ TEE: 2 });
    expect(enough.sales.rows.get(kept)?.releasedHolders).toEqual([]);
    expect(enough.reservations.reservedAt("s", "TEE")).toBe(3);

    const short = world();
    short.promise({ type: "cart", id: "c" }, "s", "TEE", 3);
    const lost = await short.record({ TEE: 3 });
    expect(short.sales.rows.get(lost)?.releasedHolders).toEqual(["« cart c »"]);
    expect(short.reservations.reservedAt("s", "TEE")).toBe(0);
  });

  it("un SKU inconnu ne laisse ni écart, ni trace, ni mouvement", async () => {
    const { record, postings, journal, discrepancies } = world();
    await expect(record({ TEE: 9, FAUTE: 1 })).rejects.toBeInstanceOf(UnknownSoldSkuError);
    expect(postings.posted).toEqual([]);
    expect(journal.types()).toEqual([]);
    expect(await discrepancies.openAt("s")).toEqual([]);
  });
});
