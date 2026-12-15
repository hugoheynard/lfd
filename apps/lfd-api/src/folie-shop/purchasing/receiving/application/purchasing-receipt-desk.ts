import { Injectable } from "@nestjs/common";

import { Journal } from "../../../../platform/journal/journal.js";
import {
  PurchaseReceiptDesk,
  type HeldPurchase,
  type PurchasePrice,
  type ReceivedPieces,
} from "../../../stock/channels/purchasing/index.js";
import { LandedCostsReader } from "../../landed-cost/domain/ports/landed-costs.reader.js";
import type { PurchaseOrder } from "../../purchase-order/domain/entities/purchase-order.js";
import { PurchaseOrderRepository } from "../../purchase-order/domain/ports/purchase-order.repository.js";
import { PURCHASE_ORDER_FACTS } from "../../purchase-order/domain/purchase-order-facts.js";
import {
  requireOrder,
  saveOrder,
} from "../../purchase-order/application/purchase-order-support.js";
import { CurrencyCode } from "../../shared/domain/currency-code.js";
import { requireShipment, saveShipment } from "../../shipment/application/shipment-support.js";
import { OrderItemNotFoundError } from "../../shipment/domain/errors/shipment-errors.js";
import { ShipmentRepository } from "../../shipment/domain/ports/shipment.repository.js";
import { ShippableItemsHold } from "../../shipment/domain/ports/shippable-items.js";
import { SHIPMENT_FACTS } from "../../shipment/domain/shipment-facts.js";
import { ReceivedOrderCancelledError } from "../domain/errors/receiving-errors.js";
import { PurchaseReceipts } from "../domain/ports/purchase-receipts.js";

/**
 * **Les achats, côté réception** (`plan-stock.md`, § 5.6) : ils implémentent
 * le comptoir que le stock déclare. Les deux gestes rejoignent l'unité de
 * travail de la validation. Les verrous se prennent dans l'ordre de tout
 * geste des achats : les commandes, puis le conteneur.
 *
 * Chacun inscrit ses propres faits : le conteneur reçu, la commande soldée
 * parce que tout est arrivé.
 */
@Injectable()
export class PurchasingReceiptDesk extends PurchaseReceiptDesk {
  constructor(
    private readonly items: ShippableItemsHold,
    private readonly shipments: ShipmentRepository,
    private readonly costs: LandedCostsReader,
    private readonly orders: PurchaseOrderRepository,
    private readonly receipts: PurchaseReceipts,
    private readonly journal: Journal,
  ) {
    super();
  }

  async hold(shipmentId: string, orderItemIds: readonly string[]): Promise<HeldPurchase> {
    const orders = await this.ordersOf(shipmentId, orderItemIds);
    const cancelled = orders.find((order) => order.status === "cancelled");
    if (cancelled !== undefined) {
      throw new ReceivedOrderCancelledError(cancelled.reference);
    }
    await requireShipment(this.shipments, shipmentId);
    const landed = await this.costs.of(shipmentId);
    const prices = new Map(orders.flatMap(pricesOf));
    return {
      prices: new Map([...prices].filter(([id]) => orderItemIds.includes(id))),
      costs: (landed?.costs ?? []).map(({ amountCents, allocation }) => ({
        amountCents,
        allocation,
      })),
    };
  }

  async receive(shipmentId: string, received: readonly ReceivedPieces[]): Promise<void> {
    const shipment = await requireShipment(this.shipments, shipmentId);
    shipment.receive();
    await this.receipts.add(shipmentId, received);
    await saveShipment(
      { shipments: this.shipments, journal: this.journal },
      shipment,
      SHIPMENT_FACTS.received,
      {
        pieces: received.reduce((sum, line) => sum + line.pieces, 0),
      },
    );
    const orders = await this.ordersOf(
      shipmentId,
      received.map((line) => line.orderItemId),
    );
    for (const order of orders) {
      if (order.closeIfReceived(await this.receipts.receivedOf(order.id))) {
        await saveOrder(
          { orders: this.orders, journal: this.journal },
          order,
          PURCHASE_ORDER_FACTS.closed,
        );
      }
    }
  }

  /** Les commandes de ces articles, sous leur verrou, dans l'ordre de leurs identifiants. */
  private async ordersOf(
    shipmentId: string,
    orderItemIds: readonly string[],
  ): Promise<readonly PurchaseOrder[]> {
    const held = await this.items.hold(orderItemIds, shipmentId);
    const orderIds = new Set<string>();
    for (const id of orderItemIds) {
      const item = held.get(id);
      if (item === undefined) {
        throw new OrderItemNotFoundError(id);
      }
      orderIds.add(item.orderId);
    }
    const orders: PurchaseOrder[] = [];
    for (const orderId of [...orderIds].sort()) {
      orders.push(await requireOrder(this.orders, orderId));
    }
    return orders;
  }
}

/** Le prix de chaque article d'une commande : celui de sa ligne, par pièce. */
function pricesOf(order: PurchaseOrder): readonly (readonly [string, PurchasePrice])[] {
  const currency = CurrencyCode.of(order.currencyCode);
  return order.lines.flatMap((line) =>
    line.items.flatMap((item) =>
      line.unitPriceMinor === null
        ? []
        : [
            [
              item.id,
              {
                unitPriceMinor: line.unitPriceMinor,
                currencyCode: currency.code,
                currencyExponent: currency.exponent,
              },
            ] as const,
          ],
    ),
  );
}
