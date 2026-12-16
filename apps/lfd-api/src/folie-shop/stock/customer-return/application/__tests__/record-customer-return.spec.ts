import {
  PostStockMovementsCommand,
  PostStockMovementsHandler,
} from "../../../ledger/application/post-stock-movements.js";
import { ledgerWorld } from "../../../ledger/application/__tests__/ledger-doubles.js";
import type {
  StockPostingLine,
  StockPostingSource,
} from "../../../ledger/domain/stock-posting-line.js";
import { InMemoryVirtualKits } from "../../../channels/__tests__/in-memory-virtual-kits.js";
import {
  RecordingOutbox,
  SettableSources,
} from "../../../fulfillment/application/__tests__/fulfillment-doubles.js";
import { StockLocation } from "../../../location/domain/entities/stock-location.js";
import { InMemoryOrderLineSales } from "../../../online-sale/application/__tests__/online-sale-doubles.js";
import { OrderLineSale } from "../../../online-sale/domain/entities/order-line-sale.js";
import { MoreReturnedThanSoldError } from "../../../online-sale/domain/errors/online-sale-errors.js";
import { SettableQuarantines } from "../../../receipt/application/__tests__/receipt-doubles.js";
import { QuarantineNotSingleError } from "../../../receipt/domain/errors/receipt-errors.js";
import { StockPostings } from "../../../reservation/domain/ports/stock-postings.js";
import { StockAnnouncer } from "../../../shared/application/stock-announcer.js";
import { CountingNumbering } from "../../../surplus/application/__tests__/statement-doubles.js";
import { InMemoryGestureIntentLedger } from "../../../../../platform/intent/__tests__/in-memory-gesture-intent.ledger.js";
import { OncePerIntent } from "../../../../../platform/intent/once-per-intent.js";
import { RecordingJournal } from "../../../../../platform/journal/__tests__/recording-journal.js";
import type { CustomerReturn, JudgedPieces } from "../../domain/entities/customer-return.js";
import { OrderLineNotSoldError } from "../../domain/errors/customer-return-errors.js";
import { CustomerReturnRepository } from "../../domain/ports/customer-return.repository.js";
import { CustomerReturnIntake } from "../customer-return-intake.js";
import {
  RecordCustomerReturnCommand,
  RecordCustomerReturnHandler,
} from "../record-customer-return.js";

class InMemoryReturns extends CustomerReturnRepository {
  readonly rows: CustomerReturn[] = [];

  add(customerReturn: CustomerReturn): Promise<void> {
    this.rows.push(customerReturn);
    return Promise.resolve();
  }
}

/** L'écriture par le vrai handler, sur le registre doublé : la valeur y est calculée, pas simulée. */
class LedgerPostings extends StockPostings {
  constructor(private readonly handler: PostStockMovementsHandler) {
    super();
  }

  post(source: StockPostingSource, lines: readonly StockPostingLine[]): Promise<void> {
    return this.handler.execute(new PostStockMovementsCommand(source, lines));
  }
}

/** Trois `TEE` vendus ligne `l1` depuis `seller`, pour 100 millicentimes. */
async function world(seller = "o") {
  const w = ledgerWorld();
  w.locations.seed(StockLocation.openShop({ id: "s", name: "Boutique", binId: "s-gen" }));
  const host = await w.locations.load("w");
  if (host !== null) {
    w.locations.seed(
      StockLocation.openQuarantine({ id: "q", name: "Quarantaine", binId: "q-1", host }),
    );
  }
  const postings = new LedgerPostings(
    new PostStockMovementsHandler(
      ...([w.locations, w.items, w.values, w.ledger, w.variances, w.uow, w.ids, w.clock] as const),
      new InMemoryVirtualKits(),
    ),
  );
  const place = { locationId: seller, binId: seller === "s" ? "s-gen" : "w-gen" };
  const piece = { itemRef: "TEE", quantity: 3, place } as const;
  await postings.post({ type: "e2e", id: "1" }, [
    { ...piece, kind: "entry", reason: "receipt", unit: "piece", valueMillicents: 100n },
  ]);
  await postings.post({ type: "order_line", id: "l1" }, [
    { ...piece, kind: "exit", reason: "sale" },
  ]);
  const sales = new InMemoryOrderLineSales();
  await sales.add(
    OrderLineSale.leave({
      ...{ orderLineRef: "l1", locationId: seller, at: new Date(0) },
      pieces: [{ sku: "TEE", quantity: 3 }],
    }),
  );
  const [returns, sources, quarantines] = [
    new InMemoryReturns(),
    new SettableSources(),
    new SettableQuarantines(),
  ];
  const [journal, outbox] = [new RecordingJournal(), new RecordingOutbox()];
  const intake = new CustomerReturnIntake(
    ...([sales, returns, w.locations, sources, quarantines, w.sourceMovements, w.values] as const),
    ...([new CountingNumbering(), postings, w.ids, w.clock] as const),
  );
  const handler = new RecordCustomerReturnHandler(
    ...([intake, new StockAnnouncer(journal, outbox, w.ids), w.uow] as const),
    new OncePerIntent(new InMemoryGestureIntentLedger(), w.clock),
  );
  const giveBack = (pieces: readonly JudgedPieces[], key = "k", orderLineRef = "l1") =>
    handler.execute(
      new RecordCustomerReturnCommand(
        { orderLineRef, warehouseId: "w", binId: null, pieces },
        ...(["staff-1", key] as const),
      ),
    );
  /** Ce qu'un retour a écrit : où, et pour combien. */
  const entered = () =>
    w.ledger.written
      .filter(({ source }) => source.type === "customer_return")
      .map(({ locationId, reason, valueMillicents }) => [locationId, reason, valueMillicents]);
  return { ...w, returns, sources, quarantines, journal, outbox, giveBack, entered, sales };
}

const pieces = (verdict: JudgedPieces["verdict"], quantity = 1): JudgedPieces => ({
  ...{ sku: "TEE", verdict, quantity },
});

describe("Enregistrer un retour client", () => {
  it("rend la valeur sortie, relue au registre, au stock du canal vendeur et en quarantaine", async () => {
    const { giveBack, entered, values, returns, outbox } = await world();
    await giveBack([pieces("restocked"), pieces("damaged"), pieces("lost")]);
    await giveBack([pieces("restocked")], "k2");
    expect(entered()).toEqual([
      ["o", "customer_return", 33n],
      ["q", "return_damaged", 34n],
      ["o", "customer_return", 33n],
    ]);
    expect(values.rows.get("TEE")).toMatchObject({ quantity: 3, valueMillicents: 100n });
    expect(returns.rows.map(({ reference }) => reference)).toEqual([
      "RC-1970-0001",
      "RC-1970-0002",
    ]);
    expect(outbox.facts.map(({ type }) => type)).toEqual([
      "folie_shop_stock.returned",
      "folie_shop_stock.returned",
    ]);
    expect(JSON.stringify(outbox.facts.map(({ payload }) => payload))).not.toContain("illicents");
  });

  it.each([
    ["vendue par une boutique", "s", false],
    ["vendue par le web, l'entrepôt n'héberge pas d'en-ligne", "o", true],
  ])("%s : la pièce rentre à l'entrepôt", async (_, seller, withoutOnline) => {
    const { giveBack, entered, sources } = await world(seller);
    if (withoutOnline) {
      sources.hosted = null;
    }
    await giveBack([pieces("restocked", 3)]);
    expect(entered()).toEqual([["w", "customer_return", 100n]]);
  });

  it("rien que des pièces perdues : un document, une annonce, aucun mouvement", async () => {
    const { giveBack, entered, returns, outbox, sales } = await world();
    await giveBack([pieces("lost", 3)]);
    expect(entered()).toEqual([]);
    expect([returns.rows.length, outbox.facts.length]).toEqual([1, 1]);
    expect(sales.rows.get("l1")?.items[0]?.returned).toBe(0);
  });

  it("rejoué, il rend le même document ; au-delà du vendu, il refuse", async () => {
    const { giveBack, returns } = await world();
    const first = await giveBack([pieces("restocked", 2)]);
    expect(await giveBack([pieces("restocked", 2)])).toBe(first);
    await expect(giveBack([pieces("restocked", 2)], "k2")).rejects.toThrow(
      MoreReturnedThanSoldError,
    );
    expect(returns.rows).toHaveLength(1);
  });

  it("refuse une ligne jamais vendue, et l'abîmé sans quarantaine unique", async () => {
    const { giveBack, quarantines, journal } = await world();
    await expect(giveBack([pieces("restocked")], "k", "autre")).rejects.toThrow(
      OrderLineNotSoldError,
    );
    quarantines.active = [];
    await expect(giveBack([pieces("damaged")])).rejects.toThrow(QuarantineNotSingleError);
    expect(journal.facts).toEqual([]);
  });
});
