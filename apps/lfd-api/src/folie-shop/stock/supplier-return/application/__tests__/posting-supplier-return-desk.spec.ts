import { ledgerWorld } from "../../../ledger/application/__tests__/ledger-doubles.js";
import {
  PostStockMovementsCommand,
  PostStockMovementsHandler,
} from "../../../ledger/application/post-stock-movements.js";
import { StockShortageError } from "../../../ledger/domain/errors/ledger-errors.js";
import type {
  StockPostingLine,
  StockPostingSource,
} from "../../../ledger/domain/stock-posting-line.js";
import { StockLocation } from "../../../location/domain/entities/stock-location.js";
import {
  StockBinNotFoundError,
  StockLocationNotFoundError,
} from "../../../location/domain/errors/location-errors.js";
import { InvalidExchangeRateError } from "../../../receipt/domain/errors/receipt-errors.js";
import { StockPostings } from "../../../reservation/domain/ports/stock-postings.js";
import { statementWorld } from "../../../surplus/application/__tests__/statement-doubles.js";
import { FreeStock } from "../../../write-off/application/write-off-support.js";
import { ReturnNotShippedError, TransitReturnError } from "../../domain/supplier-return-errors.js";
import { ActiveDeparturePlacesReader } from "../active-departure-places.reader.js";
import { NumberedSupplierReturnReferences } from "../numbered-supplier-return-references.js";
import { PostingSupplierReturnDesk } from "../posting-supplier-return-desk.js";
import { InMemoryVirtualKits } from "../../../channels/__tests__/in-memory-virtual-kits.js";

class HandledPostings extends StockPostings {
  constructor(private readonly handler: PostStockMovementsHandler) {
    super();
  }

  post(source: StockPostingSource, lines: readonly StockPostingLine[]): Promise<void> {
    return this.handler.execute(new PostStockMovementsCommand(source, lines));
  }
}

const SOURCE = { type: "folie_shop_supplier_return", id: "rf-1" };
const at = (sku: string, pieces: number, binId = "w-gen", locationId = "w") => ({
  ...{ sku, pieces, locationId, binId },
});

/** Dix TEE à l'entrepôt (six et quatre), dix à la boutique ; le registre est le vrai handler. */
async function world() {
  const { reserved, reservations, shelves, promise, numbering } = statementWorld();
  const stock = ledgerWorld();
  const { locations, items, values, ledger, variances, uow, ids, clock } = stock;
  locations.seed(StockLocation.openShop({ id: "s", name: "Boutique", binId: "s-gen" }));
  const postings = new HandledPostings(
    new PostStockMovementsHandler(
      locations,
      items,
      values,
      ledger,
      variances,
      uow,
      ids,
      clock,
      new InMemoryVirtualKits(),
    ),
  );
  const entries = [
    ["w", "w-gen", "TEE", 6, 600_001n],
    ["w", "w-a1", "TEE", 4, 400_000n],
    ["s", "s-gen", "CAP", 10, 50_000n],
  ] as const;
  for (const [locationId, binId, itemRef, quantity, valueMillicents] of entries) {
    const line = { itemRef, quantity, valueMillicents, place: { locationId, binId } };
    await postings.post({ type: "test", id: "t" }, [
      { kind: "entry", reason: "receipt", unit: "piece", ...line },
    ]);
    shelves.put(binId, itemRef, [{ locationId, onHand: quantity, picked: 0 }]);
  }
  reservations.stock("w", "TEE", 10);
  reservations.stock("s", "CAP", 10);
  const free = new FreeStock(reserved, reservations, values, shelves, postings, clock);
  const desk = new PostingSupplierReturnDesk(
    ...([locations, free, postings, stock.sourceMovements, variances, uow, ids, clock] as const),
  );
  return { ...stock, desk, promise, shelves, numbering };
}

describe("PostingSupplierReturnDesk — expédier", () => {
  it("sort chaque ligne au coût moyen, et rend sa valeur dans l'ordre demandé", async () => {
    const w = await world();
    const values = await w.desk.ship("rf-1", [
      at("TEE", 3),
      at("CAP", 10, "s-gen", "s"),
      at("TEE", 4, "w-a1"),
    ]);
    // 1 000 001 pour dix TEE : quatre sortent à 400 000, puis trois des six restantes ; les CAP emportent tout.
    expect(values).toEqual([300_001n, 50_000n, 400_000n]);
    expect(w.ledger.written.filter((row) => row.source.type === SOURCE.type)).toMatchObject([
      { itemRef: "CAP", delta: -10, reason: "supplier_return", source: SOURCE },
      { itemRef: "TEE", delta: -4 },
      { itemRef: "TEE", delta: -3 },
    ]);
    expect(w.values.rows.get("CAP")).toMatchObject({ quantity: 0, valueMillicents: 0n });
    expect(w.values.rows.get("TEE")).toMatchObject({ quantity: 3, valueMillicents: 300_000n });
  });

  it("verrouille toutes les valeurs d'abord, dans l'ordre des SKU, quel que soit l'emplacement", async () => {
    const w = await world();
    w.values.lockOrders.length = 0;
    await w.desk.ship("rf-1", [at("TEE", 1), at("CAP", 1, "s-gen", "s")]);
    expect(w.values.lockOrders[0]).toEqual(["CAP", "TEE"]);
  });

  it("une pièce promise ne part pas : le refus nomme l'article et ce qui est libre", async () => {
    const w = await world();
    w.promise({ type: "cart", id: "p" }, "w", "TEE", 8);
    const ship = w.desk.ship("rf-1", [at("TEE", 3)]);
    await expect(ship).rejects.toThrow(StockShortageError);
    await expect(ship).rejects.toThrow(/que 2 « TEE » de libre à « Entrepôt de Lyon »/);
    expect(w.ledger.written.filter((row) => row.source.type === SOURCE.type)).toEqual([]);
  });

  it("une pièce déjà dans un carton ne part pas non plus", async () => {
    const w = await world();
    w.shelves.put("w-gen", "TEE", [{ locationId: "w", onHand: 6, picked: 5 }]);
    await expect(w.desk.ship("rf-1", [at("TEE", 2)])).rejects.toThrow(
      /que 1 .* adresse « GENERAL »/,
    );
  });
});

describe("PostingSupplierReturnDesk — solder", () => {
  it("un avoir plus faible : l'écart de chaque ligne, et leur somme est la différence", async () => {
    const w = await world();
    await w.desk.ship("rf-1", [at("TEE", 3), at("CAP", 10, "s-gen", "s")]);
    const movements = w.ledger.written.length;
    const settlement = await w.desk.settleWithCredit("rf-1", {
      amountMinor: 271,
      currencyExponent: 2,
      perEuro: "1,0832",
    });
    // 2,71 $ ÷ 1,0832.
    expect(settlement).toEqual({ perEuroMicros: 1_083_200n, creditMillicents: 250_185n });
    expect(w.variances.rows).toMatchObject([
      { itemRef: "CAP", amountMillicents: 14_259n, source: SOURCE },
      { itemRef: "TEE", amountMillicents: 85_556n, source: SOURCE },
    ]);
    expect(14_259n + 85_556n).toBe(350_000n - 250_185n);
    expect(w.ledger.written).toHaveLength(movements);
  });

  it("un avoir en euros plus fort que la valeur : un écart négatif", async () => {
    const w = await world();
    await w.desk.ship("rf-1", [at("TEE", 3)]);
    const credit = { amountMinor: 400, currencyExponent: 2, perEuro: null };
    await expect(w.desk.settleWithCredit("rf-1", credit)).resolves.toEqual({
      perEuroMicros: 1_000_000n,
      creditMillicents: 400_000n,
    });
    expect(w.variances.rows).toMatchObject([{ itemRef: "TEE", amountMillicents: -100_000n }]);
  });

  it("un refus : toute la valeur sortie est un écart", async () => {
    const w = await world();
    await w.desk.ship("rf-1", [at("TEE", 3)]);
    await w.desk.settleWithoutCredit("rf-1");
    expect(w.variances.rows).toMatchObject([{ itemRef: "TEE", amountMillicents: 300_000n }]);
  });

  it("un taux illisible, ou un retour jamais sorti, ne laissent aucun écart", async () => {
    const w = await world();
    await expect(w.desk.settleWithoutCredit("rf-9")).rejects.toThrow(ReturnNotShippedError);
    const credit = { amountMinor: 400, currencyExponent: 2, perEuro: "un dollar" };
    await expect(w.desk.settleWithCredit("rf-1", credit)).rejects.toThrow(InvalidExchangeRateError);
    expect(w.variances.rows).toEqual([]);
  });
});

describe("d'où des pièces repartent", () => {
  it("rend l'emplacement et l'adresse, celle de l'entrepôt pour l'en-ligne", async () => {
    const w = await world();
    const places = new ActiveDeparturePlacesReader(w.locations);
    await expect(places.placeOf("w", "w-a1")).resolves.toEqual({
      ...{ locationId: "w", locationName: "Entrepôt de Lyon", binId: "w-a1", binCode: "A-1" },
    });
    await expect(places.placeOf("o", "w-a1")).resolves.toMatchObject({ binCode: "A-1" });
  });

  it("refuse le transit, une adresse étrangère et un emplacement inconnu", async () => {
    const w = await world();
    w.locations.seed(StockLocation.openTransit({ id: "t", name: "Transit", binId: "t-gen" }));
    const places = new ActiveDeparturePlacesReader(w.locations);
    await expect(places.placeOf("t", "t-gen")).rejects.toThrow(TransitReturnError);
    await expect(places.placeOf("w", "s-gen")).rejects.toThrow(StockBinNotFoundError);
    await expect(places.placeOf("x", "x-gen")).rejects.toThrow(StockLocationNotFoundError);
  });

  it("numérote dans l'année de Paris", async () => {
    const { numbering } = await world();
    const references = new NumberedSupplierReturnReferences(numbering);
    const newYearInParis = new Date("2000-12-31T23:30:00.000Z");
    await expect(references.next(newYearInParis)).resolves.toBe("RF-2001-0001");
  });
});
