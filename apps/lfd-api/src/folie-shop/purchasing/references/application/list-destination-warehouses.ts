import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { ActiveWarehousesReader, type ActiveWarehouse } from "../../../stock/channels/index.js";

export class ListDestinationWarehousesQuery {}

/**
 * Les entrepôts où une commande ou un conteneur peut aller. Les achats les
 * servent eux-mêmes, sous leur droit : qui commande n'a pas forcément celui de
 * lire le stock.
 */
@QueryHandler(ListDestinationWarehousesQuery)
export class ListDestinationWarehousesHandler implements IQueryHandler<
  ListDestinationWarehousesQuery,
  readonly ActiveWarehouse[]
> {
  constructor(private readonly warehouses: ActiveWarehousesReader) {}

  execute(): Promise<readonly ActiveWarehouse[]> {
    return this.warehouses.all();
  }
}
