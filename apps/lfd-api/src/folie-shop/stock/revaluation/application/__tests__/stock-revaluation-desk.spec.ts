import {
  PostStockMovementsCommand,
  PostStockMovementsHandler,
} from "../../../ledger/application/post-stock-movements.js";
import { ledgerWorld } from "../../../ledger/application/__tests__/ledger-doubles.js";
import type {
  StockPostingLine,
  StockPostingSource,
} from "../../../ledger/domain/stock-posting-line.js";
import { StockPostings } from "../../../reservation/domain/ports/stock-postings.js";
import type { EnteredReceipt } from "../../domain/entered-receipt.js";
import { EnteredReceiptsReader } from "../../domain/ports/entered-receipts.reader.js";
import { EnteredReceiptMissingError } from "../../domain/revaluation-errors.js";
import {
  enteredLine,
  enteredReceipt,
} from "../../domain/services/__tests__/revaluation-fixtures.js";
import { PostingStockRevaluationDesk } from "../stock-revaluation-desk.js";

/** Les réceptions validées, par conteneur ; l'identifiant de la réception est le sien. */
class InMemoryEnteredReceipts extends EnteredReceiptsReader {
  readonly byShipment = new Map<string, EnteredReceipt>();

  ofShipment(shipmentId: string): Promise<EnteredReceipt | null> {
    return Promise.resolve(this.byShipment.get(shipmentId) ?? null);
  }

  byIds(ids: readonly string[]): Promise<ReadonlyMap<string, EnteredReceipt>> {
    const found = [...this.byShipment.values()].filter((receipt) => ids.includes(receipt.id));
    return Promise.resolve(new Map(found.map((receipt) => [receipt.id, receipt])));
  }
}

class HandledPostings extends StockPostings {
  constructor(private readonly handler: PostStockMovementsHandler) {
    super();
  }

  post(source: StockPostingSource, lines: readonly StockPostingLine[]): Promise<void> {
    return this.handler.execute(new PostStockMovementsCommand(source, lines));
  }
}

/** Dix SKU-A entrés, quatre ressortis : quarante pour cent de frais ne reviennent plus au stock. */
async function world(receipt = enteredReceipt([enteredLine({})])) {
  const stock = ledgerWorld();
  const receipts = new InMemoryEnteredReceipts();
  receipts.byShipment.set("sh-1", receipt);
  const postings = new HandledPostings(
    new PostStockMovementsHandler(
      stock.locations,
      stock.items,
      stock.values,
      stock.ledger,
      stock.variances,
      stock.uow,
      stock.ids,
      stock.clock,
    ),
  );
  const place = { locationId: "w", binId: "w-gen" };
  await postings.post({ type: "test", id: "t" }, [
    {
      kind: "entry",
      reason: "receipt",
      itemRef: "SKU-A",
      unit: "piece",
      quantity: 10,
      valueMillicents: 1_000_000n,
      place,
    },
  ]);
  await postings.post({ type: "test", id: "t" }, [
    { kind: "exit", reason: "shop_sales", itemRef: "SKU-A", quantity: 4, place },
  ]);
  const desk = new PostingStockRevaluationDesk(
    receipts,
    postings,
    stock.variances,
    stock.uow,
    stock.ids,
    stock.clock,
  );
  return { ...stock, desk };
}

const LATE = { costId: "c1", shipmentId: "sh-1", amountCents: 333, allocation: "value" } as const;

describe("PostingStockRevaluationDesk", () => {
  it("un frais tardif : la part en stock au registre, le reste en écart, sans bouger une pièce", async () => {
    const w = await world();
    await w.desk.addLateCost(LATE);
    expect(w.ledger.movements.at(-1)).toMatchObject({
      delta: 0,
      valueMillicents: 199_800n,
      reason: "revaluation",
      locationId: "w",
      binId: "w-gen",
    });
    expect(w.variances.rows).toMatchObject([
      {
        itemRef: "SKU-A",
        amountMillicents: 133_200n,
        source: { type: "folie_shop_landed_cost", id: "c1" },
      },
    ]);
    expect(w.values.rows.get("SKU-A")).toMatchObject({ quantity: 6, valueMillicents: 799_800n });
    const ledger = w.ledger.movements.reduce((sum, movement) => sum + movement.valueMillicents, 0n);
    expect(ledger).toBe(799_800n);
  });

  it("un frais que personne ne porte devient un écart sans article", async () => {
    const w = await world(enteredReceipt([]));
    await w.desk.addLateCost(LATE);
    expect(w.variances.rows).toMatchObject([{ itemRef: null, amountMillicents: 333_000n }]);
    expect(w.values.rows.get("SKU-A")).toMatchObject({ valueMillicents: 600_000n });
  });

  it("un écart de facture s'inscrit sous la facture", async () => {
    const w = await world();
    await w.desk.settlePriceGaps("inv-1", [
      { receiptId: "r1", orderItemId: "i1", pieces: 10, unitGapMinor: -10, currencyExponent: 2 },
    ]);
    expect(w.ledger.movements.at(-1)?.valueMillicents).toBe(-60_000n);
    expect(w.variances.rows).toMatchObject([
      { amountMillicents: -40_000n, source: { type: "folie_shop_supplier_invoice", id: "inv-1" } },
    ]);
  });

  it("un conteneur sans réception validée est refusé, et rien ne s'écrit", async () => {
    const w = await world();
    const before = w.ledger.movements.length;
    await expect(w.desk.addLateCost({ ...LATE, shipmentId: "sh-9" })).rejects.toBeInstanceOf(
      EnteredReceiptMissingError,
    );
    expect(w.ledger.movements).toHaveLength(before);
    expect(w.variances.rows).toEqual([]);
  });
});
