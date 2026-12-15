import { VariantByBarcodeReader } from "../../../../catalogue/channels/index.js";
import { StockDiscrepancy } from "../../../discrepancy/domain/entities/stock-discrepancy.js";
import { OpenDiscrepancyCountHandler } from "../../../discrepancy/application/open-discrepancy-count.js";
import { NoOpenDiscrepancyError } from "../../../discrepancy/domain/errors/discrepancy-errors.js";
import {
  preparedTransfer,
  statementWorld,
} from "../../../surplus/application/__tests__/statement-doubles.js";
import type { CountSnapshot } from "../../domain/entities/count-state.js";
import { StockCount } from "../../domain/entities/stock-count.js";
import { StockCountNotFoundError, UnknownCountSkuError } from "../../domain/errors/count-errors.js";
import { CountEntryLog } from "../../domain/ports/count-entry-log.js";
import { StockCountRepository } from "../../domain/ports/stock-count.repository.js";
import { ApproveStockCountHandler } from "../approve-stock-count.js";
import { CancelStockCountHandler } from "../cancel-stock-count.js";
import { CountOpener } from "../count-opener.js";
import { CountSettlement } from "../count-settlement.js";
import { DismissCountScanHandler } from "../dismiss-count-scan.js";
import { FinishStockCountHandler } from "../finish-stock-count.js";
import { OpenStockCountCommand, OpenStockCountHandler } from "../open-stock-count.js";
import { RecordCountScansHandler } from "../record-count-scans.js";
import { RecountLineHandler } from "../recount-line.js";
import { SendBackStockCountHandler } from "../send-back-stock-count.js";
import { SetCountedLineHandler } from "../set-counted-line.js";

class InMemoryCounts extends StockCountRepository {
  readonly rows = new Map<string, CountSnapshot>();
  readonly entries = new Set<string>();

  load(id: string): Promise<StockCount | null> {
    const row = this.rows.get(id);
    return Promise.resolve(row === undefined ? null : StockCount.rehydrate(row));
  }

  save(count: StockCount): Promise<void> {
    this.rows.set(count.id, count.toPersistence());
    count.newEntries.forEach(({ entryId }) => this.entries.add(`${count.id}|${entryId}`));
    return Promise.resolve();
  }
}

class InMemoryEntryLog extends CountEntryLog {
  constructor(private readonly counts: InMemoryCounts) {
    super();
  }

  known(countId: string, entryIds: readonly string[]): Promise<ReadonlySet<string>> {
    const known = entryIds.filter((id) => this.counts.entries.has(`${countId}|${id}`));
    return Promise.resolve(new Set(known));
  }
}

class KnownBarcodes extends VariantByBarcodeReader {
  skusByCode(codes: readonly string[]): Promise<ReadonlyMap<string, string>> {
    return Promise.resolve(new Map(codes.includes("TEE") ? [["TEE", "TEE"]] : []));
  }
}

function world() {
  const stock = statementWorld();
  stock.reservations.stock("w", "TEE", 10);
  stock.reservations.stock("s", "TEE", 10);
  stock.shelves.put("w-gen", "TEE", [{ locationId: "w", onHand: 10, picked: 0 }]);
  stock.value("TEE", 10, 1_000_000n);
  const counts = new InMemoryCounts();
  const log = new InMemoryEntryLog(counts);
  const { locations, shelves, variants, journal, uow, clock, ids, intents } = stock;
  const settlement = new CountSettlement(
    ...([locations, shelves, stock.surplus, stock.values, stock.postings] as const),
    ...([stock.discrepancies, stock.bell, journal, clock] as const),
  );
  const opener = new CountOpener(
    ...([counts, locations, shelves, variants, stock.numbering, journal, ids, clock] as const),
  );
  const handlers = {
    open: new OpenStockCountHandler(opener, uow, intents),
    scan: new RecordCountScansHandler(
      ...([counts, locations, log, shelves, new KnownBarcodes(), uow, clock] as const),
    ),
    set: new SetCountedLineHandler(
      ...([counts, locations, log, shelves, variants, journal, uow, clock] as const),
    ),
    recount: new RecountLineHandler(counts, log, journal, uow, clock),
    dismiss: new DismissCountScanHandler(counts, journal, uow, clock),
    finish: new FinishStockCountHandler(counts, settlement, stock.thresholds, journal, uow, clock),
    approve: new ApproveStockCountHandler(counts, settlement, journal, uow, clock),
    sendBack: new SendBackStockCountHandler(counts, journal, uow),
    cancel: new CancelStockCountHandler(counts, journal, uow, clock),
    gaps: new OpenDiscrepancyCountHandler(stock.discrepancies, locations, opener, uow, intents),
  };
  const open = (locationId = "w", scope: CountSnapshot["scope"] = { kind: "all" }) =>
    handlers.open.execute(
      new OpenStockCountCommand({ locationId, scope }, "ana", `k${locationId}`),
    );
  const set = (countId: string, counted: number, entryId = "e1") =>
    handlers.set.execute({
      ...{ countId, entryId, counted },
      ...{ binId: "w-gen", sku: "TEE", staffUserId: "ben" },
    });
  const finish = (countId: string, missingIsAbsent = false) =>
    handlers.finish.execute({ countId, missingIsAbsent, staffUserId: "ana" });
  return { ...stock, ...handlers, counts, openCount: open, setCounted: set, finishCount: finish };
}

describe("ouvrir un inventaire", () => {
  it("le numérote, une fois par intention, et inscrit le fait sans valeur", async () => {
    const { openCount, counts, journal } = world();
    const id = await openCount();
    expect(await openCount()).toBe(id);
    expect(counts.rows.size).toBe(1);
    expect(counts.rows.get(id)?.reference).toMatch(/^INV-\d{4}-0001$/);
    expect(journal.types()).toEqual(["folie_shop_stock_count.opened"]);
  });

  it("refuse un SKU que ni le catalogue ni le stock ne connaissent", async () => {
    const { openCount } = world();
    const opening = openCount("w", { kind: "items", skus: ["TEE", "FAUTE"] });
    await expect(opening).rejects.toThrow(UnknownCountSkuError);
    await expect(opening).rejects.toThrow(/« FAUTE »/);
  });
});

describe("compter", () => {
  it("une lecture renvoyée, seule ou dans un lot recomposé, ne compte qu'une fois", async () => {
    const { openCount, scan, counts } = world();
    const countId = await openCount();
    const readings = ["a", "b"].map((scanId) => ({ scanId, binId: "w-gen", code: " TEE " }));
    await scan.execute({ countId, readings, staffUserId: "ben" });
    const again = [...readings, { scanId: "x", binId: "w-gen", code: "?" }];
    await scan.execute({ countId, readings: again, staffUserId: "ben" });
    expect(counts.rows.get(countId)).toMatchObject({
      lines: [{ counted: 2 }],
      setAside: [{ code: "?" }],
      participants: [
        { staffUserId: "ana", role: "opened" },
        { staffUserId: "ben", role: "counted" },
      ],
    });
  });

  it("un compté renvoyé ne relit pas le solde ; un renvoi de remise à zéro n'efface rien", async () => {
    const { openCount, setCounted, recount, shelves, counts } = world();
    const countId = await openCount();
    await setCounted(countId, 10);
    shelves.put("w-gen", "TEE", [{ locationId: "w", onHand: 6, picked: 0 }]);
    await setCounted(countId, 10);
    expect(counts.rows.get(countId)?.lines[0]?.lastBalance).toBe(10);
    const restart = { countId, entryId: "r", binId: "w-gen", sku: "TEE", staffUserId: "ben" };
    await recount.execute(restart);
    await setCounted(countId, 6, "e2");
    await recount.execute(restart);
    expect(counts.rows.get(countId)?.lines[0]).toMatchObject({ counted: 6, lastBalance: 6 });
  });

  it("une pièce hors catalogue et hors stock est une faute de frappe", async () => {
    const { openCount, set } = world();
    const countId = await openCount();
    const typo = { countId, entryId: "e", binId: "w-gen", counted: 1, staffUserId: "ben" };
    await expect(set.execute({ ...typo, sku: "FAUTE" })).rejects.toThrow(UnknownCountSkuError);
  });

  it("404 sur un inventaire inconnu", async () => {
    await expect(world().finishCount("absent")).rejects.toThrow(StockCountNotFoundError);
  });
});

describe("terminer", () => {
  it("sous le seuil, écrit l'écart ; rien d'écrit s'il n'y en a pas", async () => {
    const { openCount, setCounted, finishCount, thresholds, postings, journal } = world();
    thresholds.set(300);
    const countId = await openCount();
    await setCounted(countId, 8);
    await finishCount(countId);
    expect(postings.posted).toEqual([
      {
        source: { type: "stock_count", id: countId },
        lines: [
          {
            ...{ kind: "exit", reason: "count_adjust", itemRef: "TEE", quantity: 2 },
            place: { locationId: "w", binId: "w-gen" },
          },
        ],
      },
    ]);
    expect(journal.types().at(-1)).toBe("folie_shop_stock_count.validated");

    const exact = await openCount("s");
    await finishCount(exact);
    expect(postings.posted).toHaveLength(1);
  });

  /** Régression : un article jamais valorisé pèse zéro, et passait sous n'importe quel seuil. */
  it("un article jamais valorisé attend une autre personne, même sous le seuil", async () => {
    const { openCount, set, finishCount, thresholds, postings, counts } = world();
    thresholds.set(1_000_000);
    const countId = await openCount();
    await set.execute({
      ...{ countId, entryId: "e1", counted: 2 },
      ...{ binId: "w-gen", sku: "CAP", staffUserId: "ben" },
    });
    await set.execute({
      ...{ countId, entryId: "e2", counted: 10 },
      ...{ binId: "w-gen", sku: "TEE", staffUserId: "ben" },
    });
    await finishCount(countId);
    expect(counts.rows.get(countId)?.status).toBe("pending_approval");
    expect(postings.posted).toEqual([]);
  });

  it("au-dessus, attend ; approuvé, écrit, et relâche les promesses dans l'ordre des verrous", async () => {
    const built = world();
    const { openCount, setCounted, finishCount, approve, postings, counts, log } = built;
    built.prepare(preparedTransfer("t1", "TR-2000-0001"));
    built.promise({ type: "transfer", id: "t1" }, "w", "TEE", 9);
    const countId = await openCount();
    await setCounted(countId, 8);
    await finishCount(countId);
    expect(counts.rows.get(countId)?.status).toBe("pending_approval");
    expect(postings.posted).toEqual([]);

    log.calls.length = 0;
    await approve.execute({ countId, staffUserId: "dan" });
    expect(counts.rows.get(countId)).toMatchObject({
      status: "validated",
      releasedHolders: ["TR-2000-0001"],
    });
    expect(log.calls.filter((call) => !call.includes("liveOf"))).toEqual([
      "values.lockMany",
      "reservations.settle:TEE:released",
      "postings.post",
    ]);
    expect(built.notifier.notices.map((notice) => [notice.subject, notice.audience])).toEqual([
      ["Plus assez de pièces pour TR-2000-0001", "folie_shop_stock:write"],
    ]);
  });

  it("renvoyer, écarter un code, abandonner s'inscrivent", async () => {
    const { openCount, scan, dismiss, setCounted, finishCount, sendBack, cancel, journal } =
      world();
    const countId = await openCount();
    const readings = [{ scanId: "x", binId: "w-gen", code: "?" }];
    await scan.execute({ countId, readings, staffUserId: "ben" });
    await dismiss.execute({ countId, scanId: "x", staffUserId: "ben" });
    await setCounted(countId, 1);
    await finishCount(countId);
    await sendBack.execute({ countId, reason: "Recomptez." });
    await cancel.execute({ countId });
    expect(journal.types().map((type) => type.split(".")[1])).toEqual([
      ...["opened", "scan_dismissed", "line_counted", "submitted", "sent_back", "cancelled"],
    ]);
  });
});

describe("l'inventaire d'un écart de vente", () => {
  const raised = (at: Date) =>
    StockDiscrepancy.open(
      { id: "d", locationId: "s", sku: "CAP" },
      { shopSalesId: "v", pieces: 2, at },
    );

  it("compte les articles en écart, et les ferme même sans trouver d'écart", async () => {
    const { gaps, discrepancies, counts, finishCount, journal, clock } = world();
    await discrepancies.save(raised(clock.now()));
    const payload = { locationId: "s", skus: null };
    const countId = await gaps.execute({ payload, staffUserId: "ana", intentKey: "k" });
    expect(counts.rows.get(countId)?.scope).toEqual({ kind: "items", skus: ["CAP"] });
    await finishCount(countId, true);
    expect(discrepancies.rows.get("d")?.closedByCountId).toBe(countId);
    expect(journal.types()).toContain("folie_shop_stock_discrepancy.closed");
  });

  it("refuse une boutique sans écart", async () => {
    const payload = { locationId: "s", skus: ["TEE"] };
    await expect(
      world().gaps.execute({ payload, staffUserId: "ana", intentKey: "k" }),
    ).rejects.toThrow(NoOpenDiscrepancyError);
  });
});
