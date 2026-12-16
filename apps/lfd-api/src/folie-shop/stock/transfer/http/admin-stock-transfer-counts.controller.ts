import { Body, Controller, Get, HttpCode, Param, Post, Put, Query } from "@nestjs/common";
import { CommandBus, QueryBus } from "@nestjs/cqrs";

import { AgentRead } from "../../../../platform/agent-reads/agent-read.decorator.js";
import { AdminSurface } from "../../../../platform/auth/admin-surface.decorator.js";
import { Idempotent } from "../../../../platform/shared/http/idempotent.decorator.js";
import { ZodBody, ZodQuery } from "../../../../platform/shared/http/zod-body.pipe.js";
import { CloseTransferArrivalCommand } from "../application/close-transfer-arrival.js";
import { CorrectTransferCountCommand } from "../application/correct-transfer-count.js";
import { DismissTransferScanCommand } from "../application/dismiss-transfer-scan.js";
import { GetPickingListQuery, type NamedPickingListView } from "../application/get-picking-list.js";
import { RecordTransferScansCommand } from "../application/record-transfer-scans.js";
import { SetTransferPicksCommand } from "../application/set-transfer-picks.js";
import {
  arrivalScansSchema,
  pickScansSchema,
  receiveTransferSchema,
  scanPhaseSchema,
  transferCountSchema,
  transferPicksSchema,
  type ArrivalScansBody,
  type PickScansBody,
  type ReceiveTransferBody,
  type ScanPhaseBody,
  type TransferCountBody,
  type TransferPicksBody,
} from "./transfer-payloads.js";

/**
 * **Les deux comptages d'un transfert** — le prélèvement à l'origine, adresse
 * par adresse, et l'arrivée (`plan-stock.md`, § 5.7, § 6) —, au scan ou à la
 * main.
 *
 * Monté sous `/folie-shop` : `/folie-shop/admin/stock/transfers/:id/…`.
 */
@Controller("admin/stock/transfers/:id")
@AdminSurface("folie_shop_stock")
export class AdminStockTransferCountsController {
  constructor(
    private readonly commands: CommandBus,
    private readonly queries: QueryBus,
  ) {}

  /** Triée par adresse : ce qui est pris, et d'où prendre le reste. */
  @Get("picking-list")
  @AgentRead("Les pièces à prendre pour un transfert de la Folie Shop, dans l'ordre des adresses")
  pickingList(@Param("id") id: string): Promise<NamedPickingListView> {
    return this.queries.execute<GetPickingListQuery, NamedPickingListView>(
      new GetPickingListQuery(id),
    );
  }

  /** Ce qui est pris, à la main ; aussi le geste qui valide la proposition. */
  @Put("picks")
  @HttpCode(204)
  @Idempotent("pose des valeurs : les mêmes quantités ne changent rien")
  async setPicks(
    @Param("id") id: string,
    @Body(new ZodBody(transferPicksSchema)) body: TransferPicksBody,
  ): Promise<void> {
    await this.commands.execute<SetTransferPicksCommand, void>(
      new SetTransferPicksCommand(id, body.picks),
    );
  }

  /** Un lot de lectures au prélèvement, chacune sous l'identifiant tiré au poste. */
  @Post("pick-scans")
  @HttpCode(204)
  @Idempotent("clé `(transfert, comptage, lecture)` : une lecture renvoyée ne compte qu'une fois")
  async scanPicks(
    @Param("id") id: string,
    @Body(new ZodBody(pickScansSchema)) body: PickScansBody,
  ): Promise<void> {
    await this.commands.execute<RecordTransferScansCommand, void>(
      new RecordTransferScansCommand(id, "picking", body.scans),
    );
  }

  @Post("arrival-scans")
  @HttpCode(204)
  @Idempotent("clé `(transfert, comptage, lecture)` : une lecture renvoyée ne compte qu'une fois")
  async scanArrival(
    @Param("id") id: string,
    @Body(new ZodBody(arrivalScansSchema)) body: ArrivalScansBody,
  ): Promise<void> {
    await this.commands.execute<RecordTransferScansCommand, void>(
      new RecordTransferScansCommand(
        id,
        "arrival",
        body.scans.map((scan) => ({ ...scan, binId: null })),
      ),
    );
  }

  /** Écarte un code inconnu du prélèvement ou de l'arrivée (`?phase=`). */
  @Post("scans/:scanId/dismiss")
  @HttpCode(204)
  @Idempotent("pose un état : une lecture déjà écartée n'attend plus rien (404)")
  async dismissScan(
    @Param("id") id: string,
    @Param("scanId") scanId: string,
    @Query(new ZodQuery(scanPhaseSchema)) query: ScanPhaseBody,
  ): Promise<void> {
    await this.commands.execute<DismissTransferScanCommand, void>(
      new DismissTransferScanCommand(id, query.phase, scanId),
    );
  }

  /** Le compté d'un SKU à l'arrivée, à la main : il remplace ce que les lectures avaient donné. */
  @Put("counts/:sku")
  @HttpCode(204)
  @Idempotent("pose une valeur : le même compté ne change rien")
  async correctCount(
    @Param("id") id: string,
    @Param("sku") sku: string,
    @Body(new ZodBody(transferCountSchema)) body: TransferCountBody,
  ): Promise<void> {
    await this.commands.execute<CorrectTransferCountCommand, void>(
      new CorrectTransferCountCommand(id, sku, body.counted),
    );
  }

  /** Définitif : le compté entre à la destination, le manquant est perdu. */
  @Post("receive")
  @HttpCode(204)
  @Idempotent("un transfert réceptionné ne l'est pas deux fois : le rejeu est refusé (409)")
  async receive(
    @Param("id") id: string,
    @Body(new ZodBody(receiveTransferSchema)) body: ReceiveTransferBody,
  ): Promise<void> {
    await this.commands.execute<CloseTransferArrivalCommand, void>(
      new CloseTransferArrivalCommand(id, body.binId, body.everythingLost),
    );
  }
}
