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
import { InMemoryVirtualKits } from "../../../channels/__tests__/in-memory-virtual-kits.js";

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
async function world(receipt = enteredReceipt([enteredLine({})]), left = 6) {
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
      new InMemoryVirtualKits(),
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
  if (left < 10) {
    await postings.post({ type: "test", id: "t" }, [
      { kind: "exit", reason: "shop_sales", itemRef: "SKU-A", quantity: 10 - left, place },
    ]);
  }
  const desk = new PostingStockRevaluationDesk(
    receipts,
    postings,
    stock.variances,
    stock.sourceMovements,
    stock.sourceVariances,
    stock.uow,
    stock.ids,
    stock.clock,
  );
  /** Ce que deux gestes ont écrit, mouvements et écarts réunis. */
  const writtenUnder = (...types: readonly string[]): bigint =>
    [
      ...stock.ledger.written
        .filter((row) => types.includes(row.source.type))
        .map((row) => row.valueMillicents),
      ...stock.variances.rows
        .filter((row) => types.includes(row.source.type))
        .map((row) => row.amountMillicents),
    ].reduce((sum, amount) => sum + amount, 0n);
  const sell = (quantity: number) =>
    postings.post({ type: "test", id: "t" }, [
      { kind: "exit", reason: "shop_sales", itemRef: "SKU-A", quantity, place },
    ]);
  const restock = (quantity: number, valueMillicents: bigint) =>
    postings.post({ type: "test", id: "t" }, [
      {
        ...{ kind: "entry", reason: "receipt", itemRef: "SKU-A", unit: "piece" },
        ...{ quantity, valueMillicents, place },
      },
    ]);
  return { ...stock, receipts, desk, writtenUnder, sell, restock };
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

  /** Régression : chaque réception mesurait sa fraction seule, et le stock prenait tout l'écart. */
  it("une facture sur deux réceptions de dix, dix pièces restantes : le stock prend la moitié", async () => {
    const w = await world(enteredReceipt([enteredLine({})]), 10);
    w.receipts.byShipment.set("sh-2", enteredReceipt([enteredLine({})], "r2"));
    const gap = { orderItemId: "i1", pieces: 10, unitGapMinor: 10, currencyExponent: 2 };
    await w.desk.settlePriceGaps("inv-1", [
      { ...gap, receiptId: "r1" },
      { ...gap, receiptId: "r2" },
    ]);
    expect(w.ledger.movements.filter((movement) => movement.delta === 0)).toMatchObject([
      { valueMillicents: 100_000n },
    ]);
    expect(w.variances.rows).toMatchObject([{ amountMillicents: 100_000n }]);
  });

  it("un frais tardif sur deux lignes du même article, dix pièces restantes : la moitié aussi", async () => {
    const w = await world(
      enteredReceipt([enteredLine({}), enteredLine({ orderItemId: "i2" })]),
      10,
    );
    await w.desk.addLateCost(LATE);
    expect(w.ledger.movements.filter((movement) => movement.delta === 0)).toMatchObject([
      { valueMillicents: 166_500n },
    ]);
    expect(w.variances.rows).toMatchObject([{ amountMillicents: 166_500n }]);
  });

  it("contre-passer un frais reprend l'opposé de ce qui est écrit, au stock d'aujourd'hui", async () => {
    const w = await world();
    await w.desk.addLateCost(LATE);
    await w.sell(3);
    await w.desk.reverseLateCost(LATE);
    // −333 000 : trois pièces sur dix sont encore là.
    expect(w.ledger.written.at(-1)).toMatchObject({
      valueMillicents: -99_900n,
      source: { type: "folie_shop_landed_cost_reversal", id: "c1" },
    });
    expect(w.variances.rows.at(-1)).toMatchObject({ amountMillicents: -233_100n });
    expect(w.writtenUnder("folie_shop_landed_cost", "folie_shop_landed_cost_reversal")).toBe(0n);
  });

  /** Régression : le réassort arrivé entre-temps rendait deux fois ce que le frais avait mis au stock. */
  it("des pièces arrivées depuis ne font pas reprendre plus que le geste n'avait mis", async () => {
    const w = await world(undefined, 5);
    await w.desk.addLateCost({ ...LATE, amountCents: 10_000 });
    expect(w.ledger.written.at(-1)).toMatchObject({ valueMillicents: 5_000_000n });
    await w.restock(20, 2_000_000n);
    await w.desk.reverseLateCost(LATE);
    expect(w.ledger.written.at(-1)).toMatchObject({
      valueMillicents: -5_000_000n,
      source: { type: "folie_shop_landed_cost_reversal" },
    });
    expect(w.values.rows.get("SKU-A")).toMatchObject({ quantity: 25, valueMillicents: 2_500_000n });
    expect(w.writtenUnder("folie_shop_landed_cost", "folie_shop_landed_cost_reversal")).toBe(0n);
  });

  it.each([[-10], [10]])(
    "une facture de %s centimes par pièce : l'annulation rend au plus ce qu'elle avait pris",
    async (unitGapMinor) => {
      const w = await world(undefined, 5);
      const gaps = [
        { receiptId: "r1", orderItemId: "i1", pieces: 10, unitGapMinor, currencyExponent: 2 },
      ];
      await w.desk.settlePriceGaps("inv-1", gaps);
      const taken = w.ledger.written.at(-1)?.valueMillicents ?? 0n;
      expect(taken).toBe(BigInt(unitGapMinor) * 5_000n);
      await w.restock(20, 2_000_000n);
      await w.desk.reversePriceGaps("inv-1", gaps);
      expect(w.ledger.written.at(-1)).toMatchObject({ valueMillicents: -taken });
      expect(
        w.writtenUnder("folie_shop_supplier_invoice", "folie_shop_supplier_invoice_reversal"),
      ).toBe(0n);
    },
  );

  it("un geste dont rien n'était allé au stock ne lui reprend rien", async () => {
    const w = await world(undefined, 0);
    await w.desk.addLateCost(LATE);
    await w.restock(20, 2_000_000n);
    await w.desk.reverseLateCost(LATE);
    expect(w.values.rows.get("SKU-A")).toMatchObject({ valueMillicents: 2_000_000n });
    expect(w.variances.rows.map((row) => row.amountMillicents)).toEqual([333_000n, -333_000n]);
  });

  it("un frais contre-passé ne fait jamais passer la valeur sous zéro", async () => {
    const w = await world();
    await w.desk.settlePriceGaps("inv-1", [
      { receiptId: "r1", orderItemId: "i1", pieces: 10, unitGapMinor: -90, currencyExponent: 2 },
    ]);
    await w.desk.addLateCost({ ...LATE, amountCents: 1_000 });
    await w.desk.settlePriceGaps("inv-2", [
      { receiptId: "r1", orderItemId: "i1", pieces: 10, unitGapMinor: -90, currencyExponent: 2 },
    ]);
    await w.desk.reverseLateCost(LATE);
    expect(w.values.rows.get("SKU-A")?.valueMillicents).toBe(0n);
    expect(w.writtenUnder("folie_shop_landed_cost", "folie_shop_landed_cost_reversal")).toBe(0n);
  });

  it("un frais que personne ne portait se contre-passe en écart sans article", async () => {
    const w = await world(enteredReceipt([]));
    await w.desk.addLateCost(LATE);
    await w.desk.reverseLateCost(LATE);
    expect(w.variances.rows.map((row) => row.amountMillicents)).toEqual([333_000n, -333_000n]);
  });

  it("contre-passer une facture annule ses deux réceptions d'un seul mouvement", async () => {
    const w = await world(enteredReceipt([enteredLine({})]), 10);
    w.receipts.byShipment.set("sh-2", enteredReceipt([enteredLine({})], "r2"));
    const gap = { orderItemId: "i1", pieces: 10, unitGapMinor: 33, currencyExponent: 2 };
    const gaps = [
      { ...gap, receiptId: "r1" },
      { ...gap, receiptId: "r2" },
    ];
    await w.desk.settlePriceGaps("inv-1", gaps);
    await w.desk.reversePriceGaps("inv-1", gaps);
    expect(w.ledger.movements.filter((row) => row.delta === 0)).toHaveLength(2);
    expect(w.values.rows.get("SKU-A")?.valueMillicents).toBe(1_000_000n);
    expect(
      w.writtenUnder("folie_shop_supplier_invoice", "folie_shop_supplier_invoice_reversal"),
    ).toBe(0n);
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
