import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { remainingOf, ShippableItemsReader } from "../../shipment/domain/ports/shippable-items.js";

/** Un article de commande qui attend un conteneur. */
export interface ItemToShip {
  readonly orderItemId: string;
  readonly orderId: string;
  readonly orderReference: string;
  readonly sku: string;
  readonly ordered: number;
  readonly remaining: number;
}

/** Ce qui reste à mettre en conteneur chez un fournisseur, la commande passée la première d'abord. */
export class ListItemsToShipQuery {
  constructor(readonly supplierId: string) {}
}

@QueryHandler(ListItemsToShipQuery)
export class ListItemsToShipHandler implements IQueryHandler<
  ListItemsToShipQuery,
  readonly ItemToShip[]
> {
  constructor(private readonly items: ShippableItemsReader) {}

  async execute(query: ListItemsToShipQuery): Promise<readonly ItemToShip[]> {
    const items = await this.items.ofSupplier(query.supplierId, null);
    return items
      .map((item) => ({
        orderItemId: item.orderItemId,
        orderId: item.orderId,
        orderReference: item.orderReference,
        sku: item.sku,
        ordered: item.ordered,
        remaining: remainingOf(item),
      }))
      .filter((item) => item.remaining > 0);
  }
}
