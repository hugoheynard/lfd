import { Controller, Get, Query } from "@nestjs/common";
import { QueryBus } from "@nestjs/cqrs";
import { z } from "zod";

import { type Labelled } from "../../../catalogue/channels/index.js";
import { AdminSurface } from "../../../../platform/auth/admin-surface.decorator.js";
import { ZodQuery } from "../../../../platform/shared/http/zod-body.pipe.js";
import type { IncomingSupply } from "../../channels/incoming-supply.reader.js";
import { ListIncomingSupplyQuery } from "../application/list-incoming-supply.js";
import { ListItemsToShipQuery, type ItemToShip } from "../application/list-items-to-ship.js";

const toShipQuerySchema = z.strictObject({ supplierId: z.string().min(1) });
type ToShipQuery = z.infer<typeof toShipQuerySchema>;

/**
 * **Ce qui va arriver** à la Folie Shop, et ce qui attend encore un
 * conteneur (`plan-stock.md`, § 5.5). Des pièces et des dates, aucun prix.
 *
 * Monté sous `/folie-shop` : `/folie-shop/admin/purchasing/incoming` et
 * `/folie-shop/admin/purchasing/to-ship`.
 */
@Controller("admin/purchasing")
@AdminSurface("folie_shop_purchasing")
export class AdminIncomingSupplyController {
  constructor(private readonly queries: QueryBus) {}

  @Get("incoming")
  incoming(): Promise<readonly Labelled<IncomingSupply>[]> {
    return this.queries.execute<ListIncomingSupplyQuery, readonly Labelled<IncomingSupply>[]>(
      new ListIncomingSupplyQuery(),
    );
  }

  /** Le reste à expédier d'un fournisseur (`?supplierId=`) : de quoi remplir un conteneur. */
  @Get("to-ship")
  toShip(
    @Query(new ZodQuery(toShipQuerySchema)) query: ToShipQuery,
  ): Promise<readonly Labelled<ItemToShip>[]> {
    return this.queries.execute<ListItemsToShipQuery, readonly Labelled<ItemToShip>[]>(
      new ListItemsToShipQuery(query.supplierId),
    );
  }
}
