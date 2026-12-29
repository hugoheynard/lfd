import { Injectable } from "@nestjs/common";

import { EventLinkedOrders } from "../../../channels/commerce/index.js";
import { EventNotFoundError } from "../../../event/domain/errors/event-errors.js";
import { EventRepository } from "../../../event/domain/ports/event.repository.js";
import { PurchaseOrderNotFoundError } from "../../../purchase-order/domain/errors/purchase-order-errors.js";
import { PurchaseOrderReader } from "../../../purchase-order/domain/ports/purchase-order.reader.js";
import { SupplyOrderFileRepository } from "../../domain/ports/supply-order-file.repository.js";
import type { SupplySubject } from "../../domain/services/supply-judgement.js";

/**
 * **Réunit ce que la règle juge.** L'événement d'abord, pour son verrou : dans une
 * transaction, un déplacement, une émission ou une autre commande attendent, et ce
 * qui se lit ensuite ne bouge plus.
 */
@Injectable()
export class SupplySubjects {
  constructor(
    private readonly events: EventRepository,
    private readonly purchaseOrders: PurchaseOrderReader,
    private readonly files: SupplyOrderFileRepository,
    private readonly orders: EventLinkedOrders,
  ) {}

  /** @throws {EventNotFoundError} @throws {PurchaseOrderNotFoundError} inconnu, ou d'un autre événement. */
  async load(eventId: string, purchaseOrderId: string): Promise<SupplySubject> {
    const event = await this.events.load(eventId);
    if (event === null) {
      throw new EventNotFoundError(eventId);
    }
    const purchaseOrder = await this.purchaseOrders.find(eventId, purchaseOrderId);
    if (purchaseOrder === null) {
      throw new PurchaseOrderNotFoundError(purchaseOrderId);
    }
    const { orderId, supplierId } = purchaseOrder.order;
    const file = await this.files.load(orderId, supplierId);
    const [linked] = file.live === null ? [] : await this.orders.find([file.live.orderId]);
    return { event, purchaseOrder, file, linked: linked ?? null };
  }
}
