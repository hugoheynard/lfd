import { instantToLocal } from "@lfd/contracts";
import { Injectable } from "@nestjs/common";

import { IdGenerator } from "../../../../platform/id/id-generator.js";
import { Journal } from "../../../../platform/journal/journal.js";
import { Clock } from "../../../../platform/time/clock.js";
import { requireSupplier } from "../../supplier/application/supplier-support.js";
import { SupplierRepository } from "../../supplier/domain/ports/supplier.repository.js";
import { PurchaseOrder } from "../domain/entities/purchase-order.js";
import { PurchaseOrderNumbering } from "../domain/ports/purchase-order-numbering.js";
import { PurchaseOrderRepository } from "../domain/ports/purchase-order.repository.js";
import { PURCHASE_ORDER_FACTS } from "../domain/purchase-order-facts.js";
import { purchaseOrderReference } from "../domain/value-objects/purchase-order-reference.js";
import { lineAddedDetail } from "./line-added-detail.js";
import { inscribeOnOrder } from "./purchase-order-support.js";

export interface OrderDraft {
  readonly supplierId: string;
  /** L'entrepôt, et son nom s'il est en service (`null` sinon). */
  readonly destination: { readonly id: string; readonly name: string | null };
  readonly estimatedArrivalOn: string | null;
  readonly supplierReference: string | null;
  readonly seasonId: string | null;
  /** Remplit le brouillon avant qu'il s'écrive ; chaque ligne est ajoutée par l'agrégat. */
  readonly fill?: (order: PurchaseOrder) => void;
}

/**
 * Écrit un brouillon de commande et inscrit le geste. Hors d'un handler : la
 * saisie à la main et la proposition de commande ouvrent le même brouillon
 * (`plan-stock.md`, § 4.3, § 10.3).
 *
 * À appeler dans l'unité de travail du geste, qui tient le double clic.
 */
@Injectable()
export class PurchaseOrderDrafter {
  constructor(
    private readonly orders: PurchaseOrderRepository,
    private readonly suppliers: SupplierRepository,
    private readonly numbering: PurchaseOrderNumbering,
    private readonly journal: Journal,
    private readonly ids: IdGenerator,
    private readonly clock: Clock,
  ) {}

  /** Rend l'identifiant du brouillon. */
  async draft({ supplierId, destination, fill, ...draft }: OrderDraft): Promise<string> {
    const now = this.clock.now();
    const today = instantToLocal(now).day;
    const year = Number(today.slice(0, 4));
    const supplier = await requireSupplier(this.suppliers, supplierId);
    const order = PurchaseOrder.draft({
      ...draft,
      ...{ supplier, destination, today },
      id: this.ids.next(),
      reference: purchaseOrderReference(year, await this.numbering.next(year)),
      draftedAt: now,
    });
    fill?.(order);
    await this.orders.save(order);
    await inscribeOnOrder(this.journal, order, PURCHASE_ORDER_FACTS.drafted, {
      supplierId: supplier.id,
      supplier: supplier.name,
      destinationId: destination.id,
      estimatedArrivalOn: order.estimatedArrivalOn,
    });
    for (const line of order.lines) {
      await inscribeOnOrder(
        this.journal,
        order,
        PURCHASE_ORDER_FACTS.lineAdded,
        lineAddedDetail(line),
      );
    }
    return order.id;
  }
}
