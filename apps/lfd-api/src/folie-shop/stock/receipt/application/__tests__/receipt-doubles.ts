import { InMemoryGestureIntentLedger } from "../../../../../platform/intent/__tests__/in-memory-gesture-intent.ledger.js";
import { OncePerIntent } from "../../../../../platform/intent/once-per-intent.js";
import { RecordingJournal } from "../../../../../platform/journal/__tests__/recording-journal.js";
import { VariantByBarcodeReader } from "../../../../catalogue/channels/index.js";
import {
  AnnouncedPackagesReader,
  ArrivedShipmentsReader,
  AttachableItemsReader,
  PurchaseReceiptDesk,
  type AnnouncedPackage,
  type AnnouncedShipment,
  type AttachableItem,
  type AwaitedShipment,
  type HeldPurchase,
  type ReceivedPieces,
} from "../../../channels/purchasing/index.js";
import { ledgerWorld } from "../../../ledger/application/__tests__/ledger-doubles.js";
import {
  PostStockMovementsCommand,
  PostStockMovementsHandler,
} from "../../../ledger/application/post-stock-movements.js";
import type {
  StockPostingLine,
  StockPostingSource,
} from "../../../ledger/domain/stock-posting-line.js";
import { StockPostings } from "../../../reservation/domain/ports/stock-postings.js";
import { announced, purchase } from "../../domain/entities/__tests__/receipt-fixtures.js";
import type { ReceiptSnapshot, ReceiptStatus } from "../../domain/entities/receipt-state.js";
import { Receipt } from "../../domain/entities/receipt.js";
import { ReceiptAlreadyOpenError } from "../../domain/errors/receipt-errors.js";
import {
  ReceiptAllocationPolicy,
  type EnteredPieces,
} from "../../domain/ports/receipt-allocation.policy.js";
import { ReceiptScanLog } from "../../domain/ports/receipt-scan-log.js";
import { ReceiptReader, type ReceiptSummary } from "../../domain/ports/receipt.reader.js";
import { ReceiptRepository } from "../../domain/ports/receipt.repository.js";
import { WarehouseQuarantines, type Quarantine } from "../../domain/ports/warehouse-quarantines.js";
import { InMemoryVirtualKits } from "../../../channels/__tests__/in-memory-virtual-kits.js";

/** Les réceptions et leurs lectures en mémoire : un agrégat neuf à chaque lecture. */
export class InMemoryReceipts extends ReceiptRepository {
  readonly rows = new Map<string, ReceiptSnapshot>();
  readonly scanIds = new Map<string, Set<string>>();
  saves = 0;

  load(id: string): Promise<Receipt | null> {
    const row = this.rows.get(id);
    return Promise.resolve(row === undefined ? null : Receipt.rehydrate(row));
  }

  save(receipt: Receipt): Promise<void> {
    const taken = [...this.rows.values()].some(
      (row) => row.shipmentId === receipt.shipmentId && row.id !== receipt.id,
    );
    if (taken) {
      return Promise.reject(new ReceiptAlreadyOpenError(receipt.shipmentReference));
    }
    this.saves += 1;
    this.rows.set(receipt.id, receipt.toPersistence());
    const scans = this.scanIds.get(receipt.id) ?? new Set<string>();
    receipt.newScans.forEach((scan) => scans.add(scan.scanId));
    this.scanIds.set(receipt.id, scans);
    return Promise.resolve();
  }
}

/** Les lectures connues, calculées sur le dépôt doublé. */
export class InMemoryScanLog extends ReceiptScanLog {
  constructor(private readonly receipts: InMemoryReceipts) {
    super();
  }

  known(receiptId: string, scanIds: readonly string[]): Promise<ReadonlySet<string>> {
    const written = this.receipts.scanIds.get(receiptId) ?? new Set<string>();
    return Promise.resolve(new Set(scanIds.filter((scanId) => written.has(scanId))));
  }
}

export class InMemoryReceiptReader extends ReceiptReader {
  constructor(private readonly receipts: InMemoryReceipts) {
    super();
  }

  list(status: ReceiptStatus): Promise<readonly ReceiptSummary[]> {
    return Promise.resolve([...this.receipts.rows.values()].filter((row) => row.status === status));
  }

  one(id: string): Promise<ReceiptSnapshot | null> {
    return Promise.resolve(this.receipts.rows.get(id) ?? null);
  }

  openedFor(shipmentIds: readonly string[]): Promise<ReadonlySet<string>> {
    const opened = new Set([...this.receipts.rows.values()].map((row) => row.shipmentId));
    return Promise.resolve(new Set(shipmentIds.filter((id) => opened.has(id))));
  }
}

/** Le catalogue réglé par le test : chaque SKU connu, et les codes-barres qui en désignent un. */
export class SettableBarcodes extends VariantByBarcodeReader {
  readonly skus = new Map<string, string>(["MUG", "CAP", "TEE"].map((sku) => [sku, sku]));

  skusByCode(codes: readonly string[]): Promise<ReadonlyMap<string, string>> {
    return Promise.resolve(new Map([...this.skus].filter(([code]) => codes.includes(code))));
  }
}

/** Les achats, réglés par le test : conteneurs, cartons, commandes où rattacher. */
export class SettableShipments extends ArrivedShipmentsReader {
  readonly rows: AnnouncedShipment[] = [announced()];

  awaiting(): Promise<readonly AwaitedShipment[]> {
    return Promise.resolve(
      this.rows
        .filter((row) => row.awaitsReceipt)
        .map(({ id, reference, warehouseId }) => ({
          id,
          reference,
          warehouseId,
          arrivedOn: "2000-03-01",
          pieces: 1,
        })),
    );
  }

  announced(shipmentId: string): Promise<AnnouncedShipment | null> {
    return Promise.resolve(this.rows.find((row) => row.id === shipmentId) ?? null);
  }
}

export class SettablePackages extends AnnouncedPackagesReader {
  readonly byCode = new Map<string, readonly AnnouncedPackage[]>();

  packagesByCode(
    _shipmentId: string,
    codes: readonly string[],
  ): Promise<ReadonlyMap<string, readonly AnnouncedPackage[]>> {
    return Promise.resolve(new Map([...this.byCode].filter(([code]) => codes.includes(code))));
  }
}

export class SettableAttachables extends AttachableItemsReader {
  readonly items: AttachableItem[] = [];

  attachableOf(_shipmentId: string, sku: string): Promise<readonly AttachableItem[]> {
    return Promise.resolve(this.items.filter((item) => item.sku === sku));
  }
}

/** Le comptoir des achats : il note l'ordre des gestes et ce qu'il a reçu. */
export class RecordingReceiptDesk extends PurchaseReceiptDesk {
  purchase: HeldPurchase = purchase({ "it-1": 500, "it-2": 1000, "it-3": 900 });
  readonly received: (readonly ReceivedPieces[])[] = [];

  constructor(private readonly calls: string[]) {
    super();
  }

  hold(): Promise<HeldPurchase> {
    this.calls.push("desk.hold");
    return Promise.resolve(this.purchase);
  }

  receive(_shipmentId: string, received: readonly ReceivedPieces[]): Promise<void> {
    this.calls.push("desk.receive");
    this.received.push(received);
    return Promise.resolve();
  }
}

export class SettableQuarantines extends WarehouseQuarantines {
  active: readonly Quarantine[] = [
    { name: "Quarantaine", place: { locationId: "q", binId: "q-1" } },
  ];

  activeOf(): Promise<readonly Quarantine[]> {
    return Promise.resolve(this.active);
  }
}

export class RecordingAllocation extends ReceiptAllocationPolicy {
  readonly entered: (readonly EnteredPieces[])[] = [];

  constructor(private readonly calls: string[]) {
    super();
  }

  allocate({ items }: { readonly items: readonly EnteredPieces[] }): Promise<void> {
    this.calls.push("allocation");
    this.entered.push(items);
    return Promise.resolve();
  }
}

/** L'écriture au stock par le vrai handler, sur les doubles du registre. */
class HandledPostings extends StockPostings {
  constructor(private readonly handler: PostStockMovementsHandler) {
    super();
  }

  post(source: StockPostingSource, lines: readonly StockPostingLine[]): Promise<void> {
    return this.handler.execute(new PostStockMovementsCommand(source, lines));
  }
}

export function receiptWorld() {
  const stock = ledgerWorld();
  const { calls } = stock.log;
  const receipts = new InMemoryReceipts();
  const handler = new PostStockMovementsHandler(
    stock.locations,
    stock.items,
    stock.values,
    stock.ledger,
    stock.variances,
    stock.uow,
    stock.ids,
    stock.clock,
    new InMemoryVirtualKits(),
  );
  return {
    ...stock,
    calls,
    receipts,
    reader: new InMemoryReceiptReader(receipts),
    scanLog: new InMemoryScanLog(receipts),
    barcodes: new SettableBarcodes(),
    shipments: new SettableShipments(),
    packages: new SettablePackages(),
    attachables: new SettableAttachables(),
    desk: new RecordingReceiptDesk(calls),
    quarantines: new SettableQuarantines(),
    allocation: new RecordingAllocation(calls),
    postings: new HandledPostings(handler),
    journal: new RecordingJournal(),
    intents: new OncePerIntent(new InMemoryGestureIntentLedger(), stock.clock),
  };
}

export type ReceiptWorld = ReturnType<typeof receiptWorld>;
