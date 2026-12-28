import type { LivePurchaseOrder } from "../../../../event/domain/entities/event-order-book.js";
import { PurchaseOrderFile } from "../../../domain/entities/purchase-order-file.js";
import type { PurchaseOrderState } from "../../../domain/entities/purchase-order.js";
import { LivePurchaseOrders } from "../../../domain/ports/live-purchase-orders.js";
import { PurchaseOrderFileRepository } from "../../../domain/ports/purchase-order-file.repository.js";
import { PurchaseOrderNumbering } from "../../../domain/ports/purchase-order-numbering.js";
import { PurchaseOrderRecipients } from "../../../domain/ports/purchase-order-recipients.js";

/** Les bons en mémoire : chaque chargement relit ce qui a été écrit. */
export class InMemoryPurchaseOrders extends PurchaseOrderFileRepository {
  readonly rows = new Map<string, PurchaseOrderState>();

  constructor(private readonly eventOfOrder: ReadonlyMap<string, string>) {
    super();
  }

  load(orderId: string, supplierId: string): Promise<PurchaseOrderFile> {
    const states = [...this.rows.values()].filter(
      (row) => row.orderId === orderId && row.supplierId === supplierId,
    );
    return Promise.resolve(PurchaseOrderFile.rehydrate(orderId, supplierId, states));
  }

  loadHolding(eventId: string, purchaseOrderId: string): Promise<PurchaseOrderFile | null> {
    const row = this.rows.get(purchaseOrderId);
    return row === undefined || this.eventOfOrder.get(row.orderId) !== eventId
      ? Promise.resolve(null)
      : this.load(row.orderId, row.supplierId);
  }

  save(file: PurchaseOrderFile): Promise<void> {
    for (const { snapshot } of [...file.closed, ...(file.issued === null ? [] : [file.issued])]) {
      this.rows.set(snapshot.id, snapshot);
    }
    return Promise.resolve();
  }
}

/** Compte par année, et note ce qu'on lui demande. */
export class CountingNumbering extends PurchaseOrderNumbering {
  readonly asked: number[] = [];

  nextRank(year: number): Promise<number> {
    this.asked.push(year);
    return Promise.resolve(this.asked.filter((each) => each === year).length);
  }
}

/** Note les effacements demandés. */
export class RecordingRecipients extends PurchaseOrderRecipients {
  readonly erased: { readonly eventId: string; readonly at: Date }[] = [];

  eraseForEvent(eventId: string, at: Date): Promise<void> {
    this.erased.push({ eventId, at });
    return Promise.resolve();
  }
}

/** Les bons en vigueur donnés d'avance, les mêmes pour toute commande. */
export class KnownLivePurchaseOrders extends LivePurchaseOrders {
  constructor(private readonly known: readonly LivePurchaseOrder[] = []) {
    super();
  }

  ofOrder(): Promise<readonly LivePurchaseOrder[]> {
    return Promise.resolve(this.known);
  }
}
