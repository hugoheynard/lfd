import {
  ReceivedQuantitiesReader,
  StockRevaluationDesk,
  type LateApproachCost,
  type ReceivedPriceGap,
  type ReceivedQuantity,
} from "../../../../stock/channels/index.js";
import { purchasingWorld } from "../../../purchase-order/application/__tests__/purchasing-doubles.js";
import type {
  PurchasingStatus,
  SupplierSnapshot,
} from "../../../supplier/domain/entities/supplier.js";
import { declaredSupplier } from "../../../supplier/domain/entities/__tests__/supplier-fixtures.js";
import { SupplierReader } from "../../../supplier/domain/ports/supplier.reader.js";
import type { InvoiceableItem } from "../../domain/entities/invoice-line.js";
import {
  SupplierInvoice,
  type SupplierInvoiceSnapshot,
  type SupplierInvoiceStatus,
} from "../../domain/entities/supplier-invoice.js";
import { InvoiceNumberHolders } from "../../domain/ports/invoice-number-holders.js";
import {
  InvoiceableItemsHold,
  InvoiceableItemsReader,
  OrderedItemsReader,
} from "../../domain/ports/invoiceable-items.js";
import {
  SupplierInvoiceReader,
  type StoredSupplierInvoice,
  type SupplierInvoiceSummary,
} from "../../domain/ports/supplier-invoice.reader.js";
import { SupplierInvoiceRepository } from "../../domain/ports/supplier-invoice.repository.js";
import type { ValidatedInvoiceLine } from "../../domain/entities/supplier-invoice-state.js";
import { ValidatedInvoiceLines } from "../../domain/ports/validated-invoice-lines.js";
import { ValidatedInvoicePieces } from "../../domain/ports/validated-invoice-pieces.js";
import { InvoiceFiguresSource } from "../invoice-figures-source.js";

/** Les factures en mémoire ; les lecteurs ci-dessous CALCULENT sur les mêmes lignes. */
export class InMemoryInvoices extends SupplierInvoiceRepository {
  readonly rows = new Map<string, SupplierInvoiceSnapshot>();

  constructor(private readonly calls: string[]) {
    super();
  }

  load(id: string): Promise<SupplierInvoice | null> {
    this.calls.push("invoice.load");
    const row = this.rows.get(id);
    return Promise.resolve(row === undefined ? null : SupplierInvoice.rehydrate(row));
  }

  save(invoice: SupplierInvoice): Promise<void> {
    this.calls.push("invoice.save");
    this.rows.set(invoice.id, invoice.toPersistence());
    return Promise.resolve();
  }
}

class CalculatedNumberHolders extends InvoiceNumberHolders {
  constructor(private readonly invoices: InMemoryInvoices) {
    super();
  }

  holderOf(supplierId: string, number: string): Promise<string | null> {
    const holder = [...this.invoices.rows.values()].find(
      (row) =>
        row.supplierId === supplierId &&
        (row.status === "draft" || row.status === "validated") &&
        row.number.toLowerCase() === number.toLowerCase(),
    );
    return Promise.resolve(holder?.id ?? null);
  }
}

class CalculatedValidatedPieces extends ValidatedInvoicePieces {
  constructor(
    private readonly invoices: InMemoryInvoices,
    private readonly calls: string[],
  ) {
    super();
  }

  piecesOf(orderItemIds: readonly string[]): Promise<ReadonlyMap<string, number>> {
    this.calls.push("validated.read");
    const pieces = new Map<string, number>();
    for (const row of this.invoices.rows.values()) {
      for (const line of row.status === "validated" ? row.lines : []) {
        if (orderItemIds.includes(line.orderItemId)) {
          pieces.set(line.orderItemId, (pieces.get(line.orderItemId) ?? 0) + line.pieces);
        }
      }
    }
    return Promise.resolve(pieces);
  }
}

class CalculatedInvoiceReader extends SupplierInvoiceReader {
  constructor(private readonly invoices: InMemoryInvoices) {
    super();
  }

  list(_status: SupplierInvoiceStatus): Promise<readonly SupplierInvoiceSummary[]> {
    return Promise.resolve([]);
  }

  one(id: string): Promise<StoredSupplierInvoice | null> {
    const row = this.invoices.rows.get(id);
    return Promise.resolve(row === undefined ? null : { ...row, supplierName: "Atelier Ningbo" });
  }
}

/** Les articles de commande réglés par le test, lus ou verrouillés. */
class SettableItems extends InvoiceableItemsReader {
  readonly rows = new Map<string, InvoiceableItem>();

  itemsOf(ids: readonly string[]): Promise<ReadonlyMap<string, InvoiceableItem>> {
    return Promise.resolve(new Map([...this.rows].filter(([id]) => ids.includes(id))));
  }
}

class LoggedHold extends InvoiceableItemsHold {
  constructor(
    private readonly items: SettableItems,
    private readonly calls: string[],
  ) {
    super();
  }

  hold(ids: readonly string[]): Promise<ReadonlyMap<string, InvoiceableItem>> {
    this.calls.push("orders.hold");
    return this.items.itemsOf(ids);
  }
}

export class SettableReceived extends ReceivedQuantitiesReader {
  readonly byItem = new Map<string, readonly ReceivedQuantity[]>();

  constructor(private readonly calls: string[]) {
    super();
  }

  receivedOf(): Promise<ReadonlyMap<string, readonly ReceivedQuantity[]>> {
    this.calls.push("received.read");
    return Promise.resolve(this.byItem);
  }
}

/** Le comptoir du stock, qui note ce qu'on lui demande. */
export class RecordingRevaluationDesk extends StockRevaluationDesk {
  readonly lateCosts: LateApproachCost[] = [];
  readonly priceGaps: (readonly [string, readonly ReceivedPriceGap[]])[] = [];
  readonly reversedCosts: Pick<LateApproachCost, "costId" | "shipmentId">[] = [];
  readonly reversedGaps: (readonly [string, readonly ReceivedPriceGap[]])[] = [];

  constructor(private readonly calls: string[]) {
    super();
  }

  addLateCost(cost: LateApproachCost): Promise<void> {
    this.calls.push("stock.lateCost");
    this.lateCosts.push(cost);
    return Promise.resolve();
  }

  settlePriceGaps(invoiceId: string, gaps: readonly ReceivedPriceGap[]): Promise<void> {
    this.calls.push("stock.priceGaps");
    this.priceGaps.push([invoiceId, gaps]);
    return Promise.resolve();
  }

  reverseLateCost(cost: Pick<LateApproachCost, "costId" | "shipmentId">): Promise<void> {
    this.calls.push("stock.reverseLateCost");
    this.reversedCosts.push(cost);
    return Promise.resolve();
  }

  reversePriceGaps(invoiceId: string, gaps: readonly ReceivedPriceGap[]): Promise<void> {
    this.calls.push("stock.reversePriceGaps");
    this.reversedGaps.push([invoiceId, gaps]);
    return Promise.resolve();
  }
}

/** Les lignes des factures validées, calculées sur le dépôt doublé. */
class CalculatedValidatedLines extends ValidatedInvoiceLines {
  constructor(
    private readonly invoices: InMemoryInvoices,
    private readonly calls: string[],
  ) {
    super();
  }

  on(orderItemIds: readonly string[]): Promise<readonly ValidatedInvoiceLine[]> {
    this.calls.push("validatedLines.read");
    return Promise.resolve(
      [...this.invoices.rows.values()]
        .filter((row) => row.status === "validated")
        .flatMap((row) =>
          row.lines
            .filter((line) => orderItemIds.includes(line.orderItemId))
            .map((line) => ({
              invoiceId: row.id,
              number: row.number,
              validatedAt: row.validatedAt ?? row.draftedAt,
              orderItemId: line.orderItemId,
              invoicedBefore: line.settled?.invoicedBefore ?? 0,
            })),
        ),
    );
  }
}

class CalculatedOrderedItems extends OrderedItemsReader {
  constructor(private readonly items: SettableItems) {
    super();
  }

  itemsOfOrders(orderIds: readonly string[]): Promise<ReadonlyMap<string, InvoiceableItem>> {
    return Promise.resolve(
      new Map([...this.items.rows].filter(([, item]) => orderIds.includes(item.orderId))),
    );
  }
}

export class CalculatedSupplierReader extends SupplierReader {
  constructor(private readonly rows: ReadonlyMap<string, SupplierSnapshot>) {
    super();
  }

  list(status: PurchasingStatus): Promise<readonly SupplierSnapshot[]> {
    return Promise.resolve([...this.rows.values()].filter((row) => row.status === status));
  }

  one(id: string): Promise<SupplierSnapshot | null> {
    return Promise.resolve(this.rows.get(id) ?? null);
  }
}

export function invoiceWorld() {
  const base = purchasingWorld();
  const calls: string[] = [];
  const invoices = new InMemoryInvoices(calls);
  const items = new SettableItems();
  const received = new SettableReceived(calls);
  base.suppliers.seed(declaredSupplier("sup-1"));
  return {
    ...base,
    calls,
    invoices,
    items,
    received,
    numbers: new CalculatedNumberHolders(invoices),
    reader: new CalculatedInvoiceReader(invoices),
    ordered: new CalculatedOrderedItems(items),
    validatedLines: new CalculatedValidatedLines(invoices, calls),
    hold: new LoggedHold(items, calls),
    figures: new InvoiceFiguresSource(received, new CalculatedValidatedPieces(invoices, calls)),
    desk: new RecordingRevaluationDesk(calls),
    supplierReader: new CalculatedSupplierReader(base.suppliers.rows),
  };
}

export type InvoiceWorld = ReturnType<typeof invoiceWorld>;
