import { Controller, Get, Param, Query } from "@nestjs/common";
import { QueryBus } from "@nestjs/cqrs";
import { AgentRead } from "../../../../platform/agent-reads/agent-read.decorator.js";
import { z } from "zod";

import { type Labelled } from "../../../catalogue/channels/index.js";
import { AdminSurface } from "../../../../platform/auth/admin-surface.decorator.js";
import { ZodQuery } from "../../../../platform/shared/http/zod-body.pipe.js";
import type { IncomingStock, StockOnHand } from "../../channels/index.js";
import { GetItemStockQuery, type ItemStockView } from "../application/get-item-stock.js";
import { GetLocationStockQuery } from "../application/get-location-stock.js";
import { ListIncomingStockQuery } from "../application/list-incoming-stock.js";
import { ListStockOnHandQuery } from "../application/list-stock-on-hand.js";
import type { StockWithBins } from "../application/stock-with-bins.js";

const SKUS_MAX = 200;

/** `?sku=A&sku=B` ; un seul `sku` arrive en texte, pas en liste. */
const skusQuerySchema = z.strictObject({
  sku: z
    .union([z.string().min(1), z.array(z.string().min(1)).min(1).max(SKUS_MAX)])
    .transform((value) => [...new Set(typeof value === "string" ? [value] : value)]),
});
type SkusQuery = z.infer<typeof skusQuerySchema>;

/**
 * **Ce qu'on a, et ce qui arrive** (`plan-stock.md`, § 5.3, § 5.5) : par lot
 * de SKU, pour une fiche, ou pour un emplacement.
 *
 * Monté sous `/folie-shop` : `/folie-shop/admin/stock/…`. Des pièces et des
 * dates, aucune valeur : l'argent est sous `folie_shop_stock_value`.
 */
@Controller("admin/stock")
@AdminSurface("folie_shop_stock")
export class AdminStockAvailabilityController {
  constructor(private readonly queries: QueryBus) {}

  @Get("on-hand")
  @AgentRead(
    "Les pièces présentes, réservées et disponibles de plusieurs articles de la Folie Shop",
  )
  onHand(
    @Query(new ZodQuery(skusQuerySchema)) query: SkusQuery,
  ): Promise<readonly Labelled<StockOnHand>[]> {
    return this.queries.execute<ListStockOnHandQuery, readonly Labelled<StockOnHand>[]>(
      new ListStockOnHandQuery(query.sku),
    );
  }

  @Get("incoming")
  @AgentRead(
    "Les pièces qui arrivent pour plusieurs articles de la Folie Shop, par conteneur, commande ou transfert",
  )
  incoming(
    @Query(new ZodQuery(skusQuerySchema)) query: SkusQuery,
  ): Promise<readonly Labelled<IncomingStock>[]> {
    return this.queries.execute<ListIncomingStockQuery, readonly Labelled<IncomingStock>[]>(
      new ListIncomingStockQuery(query.sku),
    );
  }

  /** La fiche du stock d'un SKU : chaque emplacement, ses adresses, et l'à venir. */
  @Get("items/:sku")
  @AgentRead("Le stock d'un article de la Folie Shop à chaque emplacement, et ce qui arrive")
  item(@Param("sku") sku: string): Promise<Labelled<ItemStockView>> {
    return this.queries.execute<GetItemStockQuery, Labelled<ItemStockView>>(
      new GetItemStockQuery(sku),
    );
  }

  /** Tout ce qu'un emplacement tient, avec ses adresses. */
  @Get("locations/:id/items")
  @AgentRead("Tout le stock d'un emplacement de la Folie Shop, adresse par adresse")
  location(@Param("id") id: string): Promise<readonly Labelled<StockWithBins>[]> {
    return this.queries.execute<GetLocationStockQuery, readonly Labelled<StockWithBins>[]>(
      new GetLocationStockQuery(id),
    );
  }
}
