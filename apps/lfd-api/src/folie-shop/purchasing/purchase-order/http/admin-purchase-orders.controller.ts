import { Body, Controller, Get, HttpCode, Param, Patch, Post, Put, Query } from "@nestjs/common";
import { CommandBus, QueryBus } from "@nestjs/cqrs";

import { AdminSurface } from "../../../../platform/auth/admin-surface.decorator.js";
import { StaffUserId } from "../../../../platform/auth/staff.decorator.js";
import { Idempotent } from "../../../../platform/shared/http/idempotent.decorator.js";
import { IntentKey } from "../../../../platform/shared/http/intent-key.decorator.js";
import { ZodBody, ZodQuery } from "../../../../platform/shared/http/zod-body.pipe.js";
import { AddPackLineCommand } from "../application/add-pack-line.js";
import { AddPieceLineCommand } from "../application/add-piece-line.js";
import { CancelPurchaseOrderCommand } from "../application/cancel-purchase-order.js";
import { ChangeEstimatedArrivalCommand } from "../application/change-estimated-arrival.js";
import { ChangeSupplierOrderReferenceCommand } from "../application/change-supplier-order-reference.js";
import { ChangeOrderSeasonCommand } from "../application/change-order-season.js";
import { ClosePurchaseOrderCommand } from "../application/close-purchase-order.js";
import { DraftPurchaseOrderCommand } from "../application/draft-purchase-order.js";
import {
  GetPurchaseOrderQuery,
  type NamedPurchaseOrderView,
} from "../application/get-purchase-order.js";
import { ListPurchaseOrdersQuery } from "../application/list-purchase-orders.js";
import { PlacePurchaseOrderCommand } from "../application/place-purchase-order.js";
import { ReducePurchaseOrderLineCommand } from "../application/reduce-purchase-order-line.js";
import { RemovePurchaseOrderLineCommand } from "../application/remove-purchase-order-line.js";
import type { PurchaseOrderSummary } from "../domain/ports/purchase-order.reader.js";
import {
  addPackLineSchema,
  addPieceLineSchema,
  draftPurchaseOrderSchema,
  estimatedArrivalSchema,
  orderSeasonSchema,
  purchaseOrderStatusQuerySchema,
  reduceLineSchema,
  supplierOrderReferenceSchema,
  type AddPackLineBody,
  type AddPieceLineBody,
  type DraftPurchaseOrderBody,
  type EstimatedArrivalBody,
  type OrderSeasonBody,
  type PurchaseOrderStatusQuery,
  type ReduceLineBody,
  type SupplierOrderReferenceBody,
} from "./purchase-order-payloads.js";
import { AgentRead } from "../../../../platform/agent-reads/agent-read.decorator.js";

interface Created {
  readonly id: string;
}

/**
 * **Les commandes fournisseur de la Folie Shop** — lister, lire, commencer,
 * ajouter et retirer des lignes, réduire une quantité, corriger la date et la
 * référence, passer, annuler, solder (`plan-stock.md`, § 4.3).
 *
 * Monté sous `/folie-shop` : `/folie-shop/admin/purchasing/orders`. Aucun
 * prix n'y paraît ni ne s'y pose : le droit est `folie_shop_purchasing`, et
 * les prix ont leur route sous `folie_shop_stock_value`.
 */
@Controller("admin/purchasing/orders")
@AdminSurface("folie_shop_purchasing")
export class AdminPurchaseOrdersController {
  constructor(
    private readonly commands: CommandBus,
    private readonly queries: QueryBus,
  ) {}

  /** Les commandes d'un statut (`?status=placed`, par défaut), la plus récente d'abord. */
  @Get()
  @AgentRead("Les commandes fournisseur de la Folie Shop, par statut")
  list(
    @Query(new ZodQuery(purchaseOrderStatusQuerySchema)) query: PurchaseOrderStatusQuery,
  ): Promise<readonly PurchaseOrderSummary[]> {
    return this.queries.execute<ListPurchaseOrdersQuery, readonly PurchaseOrderSummary[]>(
      new ListPurchaseOrdersQuery(query.status),
    );
  }

  /** Une commande et ses lignes ; 404 si elle n'existe pas. */
  @Get(":id")
  @AgentRead("Une commande fournisseur de la Folie Shop et ses lignes, sans prix")
  one(@Param("id") id: string): Promise<NamedPurchaseOrderView> {
    return this.queries.execute<GetPurchaseOrderQuery, NamedPurchaseOrderView>(
      new GetPurchaseOrderQuery(id),
    );
  }

  @Post()
  async draft(
    @Body(new ZodBody(draftPurchaseOrderSchema)) body: DraftPurchaseOrderBody,
    @StaffUserId() staffUserId: string,
    @IntentKey() intentKey: string,
  ): Promise<Created> {
    const id = await this.commands.execute<DraftPurchaseOrderCommand, string>(
      new DraftPurchaseOrderCommand(body, staffUserId, intentKey),
    );
    return { id };
  }

  @Post(":id/lines/pieces")
  async addPieceLine(
    @Param("id") id: string,
    @Body(new ZodBody(addPieceLineSchema)) body: AddPieceLineBody,
    @StaffUserId() staffUserId: string,
    @IntentKey() intentKey: string,
  ): Promise<Created> {
    const lineId = await this.commands.execute<AddPieceLineCommand, string>(
      new AddPieceLineCommand(id, body.sku, body.pieces, staffUserId, intentKey),
    );
    return { id: lineId };
  }

  @Post(":id/lines/packs")
  async addPackLine(
    @Param("id") id: string,
    @Body(new ZodBody(addPackLineSchema)) body: AddPackLineBody,
    @StaffUserId() staffUserId: string,
    @IntentKey() intentKey: string,
  ): Promise<Created> {
    const lineId = await this.commands.execute<AddPackLineCommand, string>(
      new AddPackLineCommand(id, body.packId, body.packCount, staffUserId, intentKey),
    );
    return { id: lineId };
  }

  @Post(":id/lines/:lineId/remove")
  @HttpCode(204)
  @Idempotent("par existence : rejoué, le retrait bute sur la ligne qu'il a retirée (404)")
  async removeLine(@Param("id") id: string, @Param("lineId") lineId: string): Promise<void> {
    await this.commands.execute<RemovePurchaseOrderLineCommand, void>(
      new RemovePurchaseOrderLineCommand(id, lineId),
    );
  }

  /** « Le fournisseur ne livrera que 80 » : la quantité d'un SKU d'une ligne passée. */
  @Patch(":id/lines/:lineId/pieces")
  @HttpCode(204)
  @Idempotent("pose un état : la même quantité renvoyée ne s'écrit pas")
  async reduceLine(
    @Param("id") id: string,
    @Param("lineId") lineId: string,
    @Body(new ZodBody(reduceLineSchema)) body: ReduceLineBody,
  ): Promise<void> {
    await this.commands.execute<ReducePurchaseOrderLineCommand, void>(
      new ReducePurchaseOrderLineCommand(id, lineId, body.sku, body.pieces),
    );
  }

  @Patch(":id/estimated-arrival")
  @HttpCode(204)
  @Idempotent("pose un état : la même date renvoyée ne s'écrit pas")
  async changeEstimatedArrival(
    @Param("id") id: string,
    @Body(new ZodBody(estimatedArrivalSchema)) body: EstimatedArrivalBody,
  ): Promise<void> {
    await this.commands.execute<ChangeEstimatedArrivalCommand, void>(
      new ChangeEstimatedArrivalCommand(id, body.estimatedArrivalOn),
    );
  }

  @Patch(":id/supplier-reference")
  @HttpCode(204)
  @Idempotent("pose un état : la même référence renvoyée ne s'écrit pas")
  async changeSupplierReference(
    @Param("id") id: string,
    @Body(new ZodBody(supplierOrderReferenceSchema)) body: SupplierOrderReferenceBody,
  ): Promise<void> {
    await this.commands.execute<ChangeSupplierOrderReferenceCommand, void>(
      new ChangeSupplierOrderReferenceCommand(id, body.supplierReference),
    );
  }

  /** Rattache un brouillon à une saison ; `null` l'en détache. */
  @Put(":id/season")
  @HttpCode(204)
  @Idempotent("pose un état : la même saison renvoyée ne s'écrit pas")
  async changeSeason(
    @Param("id") id: string,
    @Body(new ZodBody(orderSeasonSchema)) body: OrderSeasonBody,
  ): Promise<void> {
    await this.commands.execute<ChangeOrderSeasonCommand, void>(
      new ChangeOrderSeasonCommand(id, body.seasonId),
    );
  }

  /** Refusée en 409 si elle dépasse le budget de sa saison sans un accord qui le couvre encore. */
  @Post(":id/place")
  @HttpCode(204)
  @Idempotent("pose un état : passer une commande passée ne fait rien")
  async place(@Param("id") id: string): Promise<void> {
    await this.commands.execute<PlacePurchaseOrderCommand, void>(new PlacePurchaseOrderCommand(id));
  }

  @Post(":id/cancel")
  @HttpCode(204)
  @Idempotent("pose un état : annuler une commande annulée ne fait rien")
  async cancel(@Param("id") id: string): Promise<void> {
    await this.commands.execute<CancelPurchaseOrderCommand, void>(
      new CancelPurchaseOrderCommand(id),
    );
  }

  @Post(":id/close")
  @HttpCode(204)
  @Idempotent("pose un état : solder une commande soldée ne fait rien")
  async close(@Param("id") id: string): Promise<void> {
    await this.commands.execute<ClosePurchaseOrderCommand, void>(new ClosePurchaseOrderCommand(id));
  }
}
