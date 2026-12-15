import {
  preparedTransfer,
  statementWorld,
} from "../../../surplus/application/__tests__/statement-doubles.js";
import type { ShopSales, ShopSalesSnapshot } from "../../domain/entities/shop-sales.js";
import { UnknownSoldSkuError } from "../../domain/errors/shop-sales-errors.js";
import { ShopSalesRepository } from "../../domain/ports/shop-sales.repository.js";
import { RecordShopSalesHandler } from "../record-shop-sales.js";
import { SalesDiscrepancies } from "../sales-discrepancies.js";
import { SalesSettlement } from "../sales-settlement.js";

class InMemoryShopSales extends ShopSalesRepository {
  readonly rows = new Map<string, ShopSalesSnapshot>();

  add(sales: ShopSales): Promise<void> {
    this.rows.set(sales.id, sales.toPersistence());
    return Promise.resolve();
  }
}

/** Le jour de Paris de l'horloge figée du monde doublé. */
const CLOCK_DAY = "1970-01-01";

function world() {
  const stock = statementWorld();
  stock.reservations.stock("s", "TEE", 5);
  stock.shelves.put("s-gen", "TEE", [{ locationId: "s", onHand: 5, picked: 0 }]);
  const sales = new InMemoryShopSales();
  const { locations, variants, shelves, surplus, values, postings, bell, discrepancies } = stock;
  const { journal, uow, ids, clock, intents } = stock;
  const handler = new RecordShopSalesHandler(
    ...([sales, locations, variants] as const),
    new SalesSettlement(shelves, surplus, values, postings, bell),
    new SalesDiscrepancies(discrepancies, journal, ids),
    ...([journal, uow, ids, clock, intents] as const),
  );
  const record = (lines: Readonly<Record<string, number>>, intentKey = "k") =>
    handler.execute({
      payload: {
        ...{ locationId: "s", soldOn: CLOCK_DAY, supplement: false },
        lines: Object.entries(lines).map(([sku, quantity]) => ({ sku, quantity })),
      },
      staffUserId: "ana",
      intentKey,
    });
  return { ...stock, sales, record };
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
