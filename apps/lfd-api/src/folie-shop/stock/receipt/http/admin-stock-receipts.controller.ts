import { Body, Controller, Get, HttpCode, Param, Post, Put, Query } from "@nestjs/common";
import { CommandBus, QueryBus } from "@nestjs/cqrs";

import { AdminSurface } from "../../../../platform/auth/admin-surface.decorator.js";
import { StaffUserId } from "../../../../platform/auth/staff.decorator.js";
import { Idempotent } from "../../../../platform/shared/http/idempotent.decorator.js";
import { IntentKey } from "../../../../platform/shared/http/intent-key.decorator.js";
import { ZodBody, ZodQuery } from "../../../../platform/shared/http/zod-body.pipe.js";
import type { AttachableItem, AwaitedShipment } from "../../channels/purchasing/index.js";
import { AttachUnexpectedItemCommand } from "../application/attach-unexpected-item.js";
import { ChangeReceivingBinCommand } from "../application/change-receiving-bin.js";
import { CorrectReceiptCountCommand } from "../application/correct-receipt-count.js";
import { DeclareOffOrderItemCommand } from "../application/declare-off-order-item.js";
import { DismissReceiptScanCommand } from "../application/dismiss-receipt-scan.js";
import { GetReceiptQuery } from "../application/get-receipt.js";
import { ListAttachableItemsQuery } from "../application/list-attachable-items.js";
import { ListAwaitedShipmentsQuery } from "../application/list-awaited-shipments.js";
import { ListReceiptsQuery } from "../application/list-receipts.js";
import { OpenReceiptCommand } from "../application/open-receipt.js";
import type { ReceiptView } from "../application/receipt-view.js";
import { RecordReceiptScansCommand } from "../application/record-receipt-scans.js";
import { ValidateReceiptCommand } from "../application/validate-receipt.js";
import type { ReceiptSummary } from "../domain/ports/receipt.reader.js";
import {
  attachItemSchema,
  openReceiptSchema,
  receiptCountSchema,
  receiptStatusQuerySchema,
  receivingBinSchema,
  recordScansSchema,
  type AttachItemBody,
  type OpenReceiptBody,
  type ReceiptCountBody,
  type ReceiptStatusQuery,
  type ReceivingBinBody,
  type RecordScansBody,
} from "./stock-receipt-payloads.js";
import { AgentRead } from "../../../../platform/agent-reads/agent-read.decorator.js";

/**
 * **Les réceptions de la Folie Shop** — ouvrir, compter au scan ou à la main,
 * traiter ce qui n'était pas annoncé, valider (`plan-stock.md`, § 5.6, § 6).
 *
 * Monté sous `/folie-shop` : l'adresse est `/folie-shop/admin/stock/receipts`.
 * Aucun montant n'y paraît, pas même un taux : le droit est
 * `folie_shop_stock`, et le change a ses routes.
 */
@Controller("admin/stock/receipts")
@AdminSurface("folie_shop_stock")
export class AdminStockReceiptsController {
  constructor(
    private readonly commands: CommandBus,
    private readonly queries: QueryBus,
  ) {}

  /** Les réceptions en cours (`?status=counting`, par défaut) ou validées. */
  @Get()
  @AgentRead("Les réceptions de la Folie Shop, en cours ou validées")
  list(
    @Query(new ZodQuery(receiptStatusQuerySchema)) query: ReceiptStatusQuery,
  ): Promise<readonly ReceiptSummary[]> {
    return this.queries.execute<ListReceiptsQuery, readonly ReceiptSummary[]>(
      new ListReceiptsQuery(query.status),
    );
  }

  /** Les conteneurs arrivés dont la réception n'est pas encore ouverte. */
  @Get("awaited")
  @AgentRead("Les conteneurs de la Folie Shop arrivés, sans réception ouverte")
  awaited(): Promise<readonly AwaitedShipment[]> {
    return this.queries.execute<ListAwaitedShipmentsQuery, readonly AwaitedShipment[]>(
      new ListAwaitedShipmentsQuery(),
    );
  }

  @Get(":id")
  @AgentRead("Une réception de la Folie Shop : pièces attendues et comptées")
  one(@Param("id") id: string): Promise<ReceiptView> {
    return this.queries.execute<GetReceiptQuery, ReceiptView>(new GetReceiptQuery(id));
  }

  /** Les commandes auxquelles rattacher une pièce non annoncée de ce SKU. */
  @Get(":id/unexpected/:sku/order-items")
  @AgentRead("Les commandes fournisseur auxquelles rattacher une pièce non annoncée")
  attachable(
    @Param("id") id: string,
    @Param("sku") sku: string,
  ): Promise<readonly AttachableItem[]> {
    return this.queries.execute<ListAttachableItemsQuery, readonly AttachableItem[]>(
      new ListAttachableItemsQuery(id, sku),
    );
  }

  /** Un conteneur n'a qu'une réception ; la même intention rend celle qu'elle a ouverte. */
  @Post()
  async open(
    @Body(new ZodBody(openReceiptSchema)) body: OpenReceiptBody,
    @StaffUserId() staffUserId: string,
    @IntentKey() intentKey: string,
  ): Promise<{ readonly id: string }> {
    const id = await this.commands.execute<OpenReceiptCommand, string>(
      new OpenReceiptCommand(body.shipmentId, body.binId, staffUserId, intentKey),
    );
    return { id };
  }

  @Put(":id/bin")
  @HttpCode(204)
  @Idempotent("pose une valeur : la même adresse ne change rien")
  async changeBin(
    @Param("id") id: string,
    @Body(new ZodBody(receivingBinSchema)) body: ReceivingBinBody,
  ): Promise<void> {
    await this.commands.execute<ChangeReceivingBinCommand, void>(
      new ChangeReceivingBinCommand(id, body.binId),
    );
  }

  /** Un lot de lectures, chacune sous l'identifiant tiré au poste. */
  @Post(":id/scans")
  @HttpCode(204)
  @Idempotent("clé `(réception, lecture)` : une lecture renvoyée n'est comptée qu'une fois")
  async scan(
    @Param("id") id: string,
    @Body(new ZodBody(recordScansSchema)) body: RecordScansBody,
  ): Promise<void> {
    await this.commands.execute<RecordReceiptScansCommand, void>(
      new RecordReceiptScansCommand(id, body.scans),
    );
  }

  @Post(":id/scans/:scanId/dismiss")
  @HttpCode(204)
  @Idempotent("pose un état : une lecture déjà écartée n'attend plus rien (404)")
  async dismissScan(@Param("id") id: string, @Param("scanId") scanId: string): Promise<void> {
    await this.commands.execute<DismissReceiptScanCommand, void>(
      new DismissReceiptScanCommand(id, scanId),
    );
  }

  /** Le compté d'un SKU, à la main : il remplace ce que les lectures avaient donné. */
  @Put(":id/counts/:sku")
  @HttpCode(204)
  @Idempotent("pose une valeur : le même compté ne change rien")
  async correctCount(
    @Param("id") id: string,
    @Param("sku") sku: string,
    @Body(new ZodBody(receiptCountSchema)) body: ReceiptCountBody,
  ): Promise<void> {
    await this.commands.execute<CorrectReceiptCountCommand, void>(
      new CorrectReceiptCountCommand(id, sku, body),
    );
  }

  @Put(":id/unexpected/:sku/order-item")
  @HttpCode(204)
  @Idempotent("pose un état : rattacher à la même commande ne change rien")
  async attach(
    @Param("id") id: string,
    @Param("sku") sku: string,
    @Body(new ZodBody(attachItemSchema)) body: AttachItemBody,
  ): Promise<void> {
    await this.commands.execute<AttachUnexpectedItemCommand, void>(
      new AttachUnexpectedItemCommand(id, sku, body.orderItemId),
    );
  }

  @Post(":id/unexpected/:sku/off-order")
  @HttpCode(204)
  @Idempotent("pose un état : déclarer hors commande ce qui l'est déjà ne fait rien")
  async declareOffOrder(@Param("id") id: string, @Param("sku") sku: string): Promise<void> {
    await this.commands.execute<DeclareOffOrderItemCommand, void>(
      new DeclareOffOrderItemCommand(id, sku),
    );
  }

  /** Définitif : les pièces entrent au stock et le conteneur est reçu. */
  @Post(":id/validate")
  @HttpCode(204)
  @Idempotent("une réception validée ne se valide pas deux fois : le rejeu est refusé (409)")
  async validate(@Param("id") id: string): Promise<void> {
    await this.commands.execute<ValidateReceiptCommand, void>(new ValidateReceiptCommand(id));
  }
}
