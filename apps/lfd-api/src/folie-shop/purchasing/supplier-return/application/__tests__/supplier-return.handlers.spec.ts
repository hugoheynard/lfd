import {
  DeparturePlacesReader,
  SupplierReturnDesk,
  SupplierReturnReferences,
  type DeparturePlace,
  type ReturnCredit,
  type ReturnedPieces,
  type ReturnSettlement,
} from "../../../../stock/channels/index.js";
import { purchasingWorld } from "../../../purchase-order/application/__tests__/purchasing-doubles.js";
import { PurchaseOrderReader } from "../../../purchase-order/domain/ports/purchase-order.reader.js";
import { CalculatedSupplierReader } from "../../../supplier-invoice/application/__tests__/supplier-invoice-doubles.js";
import { declaredSupplier } from "../../../supplier/domain/entities/__tests__/supplier-fixtures.js";
import type { SupplierReturnSnapshot } from "../../domain/entities/supplier-return-state.js";
import { SupplierReturn } from "../../domain/entities/supplier-return.js";
import {
  CreditNumberTakenError,
  ReturnedOrderNotFoundError,
  SupplierReturnNotFoundError,
  SupplierReturnStateError,
} from "../../domain/errors/supplier-return-errors.js";
import { CreditNumberHolders } from "../../domain/ports/credit-number-holders.js";
import { SupplierReturnValueReader } from "../../domain/ports/supplier-return-value.reader.js";
import { SupplierReturnRepository } from "../../domain/ports/supplier-return.repository.js";
import {
  CancelSupplierReturnCommand,
  CancelSupplierReturnHandler,
} from "../cancel-supplier-return.js";
import {
  CreditSupplierReturnCommand,
  CreditSupplierReturnHandler,
} from "../credit-supplier-return.js";
import {
  DraftSupplierReturnCommand,
  DraftSupplierReturnHandler,
} from "../draft-supplier-return.js";
import {
  GetSupplierReturnValueHandler,
  GetSupplierReturnValueQuery,
} from "../get-supplier-return-value.js";
import {
  RefuseSupplierReturnCommand,
  RefuseSupplierReturnHandler,
} from "../refuse-supplier-return.js";
import {
  RemoveSupplierReturnLineCommand,
  RemoveSupplierReturnLineHandler,
} from "../remove-supplier-return-line.js";
import {
  SetSupplierReturnLineCommand,
  SetSupplierReturnLineHandler,
} from "../set-supplier-return-line.js";
import { ShipSupplierReturnCommand, ShipSupplierReturnHandler } from "../ship-supplier-return.js";
import { KnownArticles } from "../../../../catalogue/channels/__tests__/known-articles.js";

class InMemoryReturns extends SupplierReturnRepository {
  readonly rows = new Map<string, SupplierReturnSnapshot>();

  load(id: string): Promise<SupplierReturn | null> {
    const row = this.rows.get(id);
    return Promise.resolve(row === undefined ? null : SupplierReturn.rehydrate(row));
  }

  save(supplierReturn: SupplierReturn): Promise<void> {
    this.rows.set(supplierReturn.id, supplierReturn.toPersistence());
    return Promise.resolve();
  }
}

class CalculatedCreditNumbers extends CreditNumberHolders {
  constructor(private readonly returns: InMemoryReturns) {
    super();
  }

  isTaken(supplierId: string, number: string): Promise<boolean> {
    return Promise.resolve(
      [...this.returns.rows.values()].some(
        ({ settlement, supplierId: owner }) =>
          owner === supplierId &&
          settlement?.outcome === "credited" &&
          settlement.credit.number.toLowerCase() === number.toLowerCase(),
      ),
    );
  }
}

class StoredValues extends SupplierReturnValueReader {
  constructor(private readonly returns: InMemoryReturns) {
    super();
  }

  one(id: string): Promise<SupplierReturnSnapshot | null> {
    return Promise.resolve(this.returns.rows.get(id) ?? null);
  }
}

/** Le comptoir du stock : mille millicentimes la pièce, et il note ce qu'on lui demande. */
class RecordingReturnDesk extends SupplierReturnDesk {
  readonly shipped: (readonly [string, readonly ReturnedPieces[]])[] = [];
  readonly credits: (readonly [string, ReturnCredit])[] = [];
  readonly refused: string[] = [];

  ship(returnId: string, lines: readonly ReturnedPieces[]): Promise<readonly bigint[]> {
    this.shipped.push([returnId, lines]);
    return Promise.resolve(lines.map((line) => BigInt(line.pieces) * 1_000n));
  }

  settleWithCredit(returnId: string, credit: ReturnCredit): Promise<ReturnSettlement> {
    this.credits.push([returnId, credit]);
    return Promise.resolve({ perEuroMicros: 1_083_200n, creditMillicents: 2_500n });
  }

  settleWithoutCredit(returnId: string): Promise<void> {
    this.refused.push(returnId);
    return Promise.resolve();
  }
}

class OnePlace extends DeparturePlacesReader {
  placeOf(locationId: string, binId: string): Promise<DeparturePlace> {
    return Promise.resolve({ locationId, binId, locationName: "Quarantaine", binCode: "Q-1" });
  }
}

class CountingReferences extends SupplierReturnReferences {
  private last = 0;

  next(): Promise<string> {
    this.last += 1;
    return Promise.resolve(`RF-1970-000${String(this.last)}`);
  }
}

class NoOrders extends PurchaseOrderReader {
  list(): Promise<readonly []> {
    return Promise.resolve([]);
  }

  one(): Promise<null> {
    return Promise.resolve(null);
  }
}

function world() {
  const base = purchasingWorld();
  const { suppliers, journal, uow, ids, clock, intents } = base;
  suppliers.seed(declaredSupplier("sup-1"));
  const returns = new InMemoryReturns();
  const desk = new RecordingReturnDesk();
  const reader = new CalculatedSupplierReader(suppliers.rows);
  const drafts = new DraftSupplierReturnHandler(
    ...([returns, suppliers, new NoOrders(), new CountingReferences()] as const),
    ...([journal, uow, ids, clock, intents] as const),
  );
  const credits = new CreditSupplierReturnHandler(
    ...([
      returns,
      new CalculatedCreditNumbers(returns),
      desk,
      reader,
      journal,
      uow,
      clock,
    ] as const),
  );
  const draft = (key = "k", orderId: string | null = null) =>
    drafts.execute(new DraftSupplierReturnCommand({ supplierId: "sup-1", orderId }, "ana", key));
  const setLine = (id: string, pieces = 3) =>
    new SetSupplierReturnLineHandler(returns, new OnePlace(), journal, uow).execute(
      new SetSupplierReturnLineCommand(id, {
        ...{ sku: "SKU-A", locationId: "q", binId: "q-1", pieces, reason: "defect" },
      }),
    );
  const ship = (id: string) =>
    new ShipSupplierReturnHandler(returns, desk, reader, journal, uow, clock).execute(
      new ShipSupplierReturnCommand(id),
    );
  const credit = (id: string, number = "AV-1") =>
    credits.execute(
      new CreditSupplierReturnCommand(id, {
        ...{ number, issuedOn: "1970-01-01", currencyCode: "USD", amountMinor: 7_919 },
        perEuro: "1.0832",
      }),
    );
  const refuse = (id: string, reason = "hors délai, 79 $ perdus") =>
    new RefuseSupplierReturnHandler(returns, desk, reader, journal, uow, clock).execute(
      new RefuseSupplierReturnCommand(id, reason),
    );
  const cancel = (id: string) =>
    new CancelSupplierReturnHandler(returns, journal, uow, clock).execute(
      new CancelSupplierReturnCommand(id),
    );
  const remove = (id: string) =>
    new RemoveSupplierReturnLineHandler(returns, journal, uow).execute(
      new RemoveSupplierReturnLineCommand(id, { sku: "SKU-A", locationId: "q", binId: "q-1" }),
    );
  const value = (id: string) =>
    new GetSupplierReturnValueHandler(new StoredValues(returns), new KnownArticles()).execute(
      new GetSupplierReturnValueQuery(id),
    );
  async function shipped(key = "k") {
    const id = await draft(key);
    await setLine(id);
    await ship(id);
    return id;
  }
  return {
    ...{ ...base, returns, desk, draft, setLine, remove, ship, credit, refuse, cancel, value },
    shipped,
  };
}

describe("les retours au fournisseur — préparer", () => {
  it("une intention n'en ouvre qu'un, numéroté, et le journal cite le fournisseur", async () => {
    const w = world();
    const id = await w.draft();
    expect(await w.draft()).toBe(id);
    expect(w.returns.rows.get(id)?.reference).toBe("RF-1970-0001");
    expect(w.journal.facts).toMatchObject([
      {
        type: "folie_shop_supplier_return.drafted",
        payload: { subjectLabel: "RF-1970-0001", supplier: "Atelier Ningbo", order: null },
      },
    ]);
    await expect(w.draft("k2", "o-9")).rejects.toThrow(ReturnedOrderNotFoundError);
  });

  it("une ligne renvoyée telle quelle ne se trace pas deux fois ; retirée, elle se dit", async () => {
    const w = world();
    const id = await w.draft();
    await w.setLine(id);
    await w.setLine(id);
    await w.remove(id);
    await w.cancel(id);
    await w.cancel(id);
    expect(w.journal.types().slice(1)).toEqual([
      "folie_shop_supplier_return.line_set",
      "folie_shop_supplier_return.line_removed",
      "folie_shop_supplier_return.cancelled",
    ]);
    expect(w.journal.facts[1]?.payload).toMatchObject({
      ...{ sku: "SKU-A", pieces: 3, reason: "defect", location: "Quarantaine", bin: "Q-1" },
    });
    await expect(w.ship("inconnu")).rejects.toThrow(SupplierReturnNotFoundError);
  });
});

describe("les retours au fournisseur — expédier et solder", () => {
  it("fige la valeur que le stock a fait sortir, une seule fois", async () => {
    const w = world();
    const id = await w.shipped();
    expect(w.returns.rows.get(id)).toMatchObject({
      status: "shipped",
      lines: [{ valueMillicents: 3_000n }],
    });
    await expect(w.ship(id)).rejects.toThrow(SupplierReturnStateError);
    expect(w.desk.shipped).toHaveLength(1);
    expect(await w.value(id)).toMatchObject({
      shippedMillicents: 3_000n,
      credit: null,
      varianceMillicents: null,
    });
  });

  it("un avoir solde, et l'écart se lit sous le droit de la valeur", async () => {
    const w = world();
    const id = await w.shipped();
    await w.credit(id);
    expect(w.desk.credits).toEqual([
      [id, { amountMinor: 7_919, currencyExponent: 2, perEuro: "1.0832" }],
    ]);
    expect(await w.value(id)).toMatchObject({
      status: "settled",
      credit: { number: "AV-1", amountMinor: 7_919, currencyExponent: 2, valueMillicents: 2_500n },
      varianceMillicents: 500n,
    });
    expect(w.journal.facts.at(-1)).toMatchObject({
      type: "folie_shop_supplier_return.credited",
      payload: { pieces: 3, creditNumber: "AV-1" },
    });
    expect(JSON.stringify(w.journal.facts)).not.toMatch(/7919|2500/);
    await expect(w.credit(id, "AV-2")).rejects.toThrow(SupplierReturnStateError);
    expect(w.desk.credits).toHaveLength(1);
  });

  it("un numéro d'avoir ne solde qu'un retour du même fournisseur", async () => {
    const w = world();
    await w.credit(await w.shipped());
    const second = await w.shipped("k2");
    await expect(w.credit(second, "av-1")).rejects.toThrow(CreditNumberTakenError);
    expect(w.returns.rows.get(second)?.status).toBe("shipped");
    expect(w.desk.credits).toHaveLength(1);
  });

  it("un refus perd toute la valeur, et le journal tait le motif", async () => {
    const w = world();
    const id = await w.shipped();
    await w.refuse(id);
    expect(w.desk.refused).toEqual([id]);
    expect(await w.value(id)).toMatchObject({ credit: null, varianceMillicents: 3_000n });
    expect(JSON.stringify(w.journal.facts)).not.toContain("79 $");
    await expect(w.refuse(id)).rejects.toThrow(SupplierReturnStateError);
  });

  it("un brouillon ne se solde pas, et rien n'est demandé au stock", async () => {
    const w = world();
    const id = await w.draft();
    await expect(w.credit(id)).rejects.toThrow(SupplierReturnStateError);
    await expect(w.refuse(id)).rejects.toThrow(SupplierReturnStateError);
    expect([w.desk.credits, w.desk.refused]).toEqual([[], []]);
  });
});
