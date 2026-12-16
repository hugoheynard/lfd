import { Body, Controller, Get, HttpCode, Param, Post, Query } from "@nestjs/common";
import { CommandBus, QueryBus } from "@nestjs/cqrs";

import { AgentRead } from "../../../../platform/agent-reads/agent-read.decorator.js";
import { AdminSurface } from "../../../../platform/auth/admin-surface.decorator.js";
import { StaffUserId } from "../../../../platform/auth/staff.decorator.js";
import { Idempotent } from "../../../../platform/shared/http/idempotent.decorator.js";
import { IntentKey } from "../../../../platform/shared/http/intent-key.decorator.js";
import { ZodBody, ZodQuery } from "../../../../platform/shared/http/zod-body.pipe.js";
import { CancelStockCountCommand } from "../application/cancel-stock-count.js";
import { DismissCountScanCommand } from "../application/dismiss-count-scan.js";
import { FinishStockCountCommand } from "../application/finish-stock-count.js";
import { GetStockCountQuery, type NamedCountView } from "../application/get-stock-count.js";
import { ListStockCountsQuery } from "../application/list-stock-counts.js";
import { OpenStockCountCommand } from "../application/open-stock-count.js";
import { RecordCountScansCommand } from "../application/record-count-scans.js";
import { RecountLineCommand } from "../application/recount-line.js";
import { SetCountedLineCommand } from "../application/set-counted-line.js";
import type { CountRecord } from "../domain/ports/stock-count.reader.js";
import {
  countedLineSchema,
  countScansSchema,
  countStatusQuerySchema,
  finishCountSchema,
  openCountSchema,
  recountSchema,
  statusesOf,
  type CountedLineBody,
  type CountScansBody,
  type CountStatusQuery,
  type FinishCountBody,
  type OpenCountBody,
  type RecountBody,
} from "./count-payloads.js";

/**
 * **Les inventaires de la Folie Shop** (`plan-stock.md`, § 5.8) : ouvrir,
 * compter au scan ou à la main, terminer.
 *
 * Monté sous `/folie-shop` : `/folie-shop/admin/stock/counts`. Des pièces,
 * aucune valeur : le droit est `folie_shop_stock`. L'approbation est sous
 * `/folie-shop/admin/stock-value/counts`.
 */
@Controller("admin/stock/counts")
@AdminSurface("folie_shop_stock")
export class AdminStockCountsController {
  constructor(
    private readonly commands: CommandBus,
    private readonly queries: QueryBus,
  ) {}

  /** Ceux en cours (`?status=open`, par défaut), ou d'un seul état. */
  @Get()
  @AgentRead("Les inventaires de la Folie Shop, par état")
  list(
    @Query(new ZodQuery(countStatusQuerySchema)) query: CountStatusQuery,
  ): Promise<readonly CountRecord[]> {
    return this.queries.execute<ListStockCountsQuery, readonly CountRecord[]>(
      new ListStockCountsQuery(statusesOf(query)),
    );
  }

  @Get(":id")
  @AgentRead(
    "Un inventaire de la Folie Shop : attendu, compté et écart de chaque article, sans montant",
  )
  one(@Param("id") id: string): Promise<NamedCountView> {
    return this.queries.execute<GetStockCountQuery, NamedCountView>(new GetStockCountQuery(id));
  }

  @Post()
  async open(
    @Body(new ZodBody(openCountSchema)) body: OpenCountBody,
    @StaffUserId() staffUserId: string,
    @IntentKey() intentKey: string,
  ): Promise<{ readonly id: string }> {
    const id = await this.commands.execute<OpenStockCountCommand, string>(
      new OpenStockCountCommand(body, staffUserId, intentKey),
    );
    return { id };
  }

  /** Un lot de lectures, chacune sous l'identifiant tiré au poste. */
  @Post(":id/scans")
  @HttpCode(204)
  @Idempotent("clé `(inventaire, saisie)` : une lecture renvoyée ne compte qu'une fois")
  async scan(
    @Param("id") id: string,
    @Body(new ZodBody(countScansSchema)) body: CountScansBody,
    @StaffUserId() staffUserId: string,
  ): Promise<void> {
    await this.commands.execute<RecordCountScansCommand, void>(
      new RecordCountScansCommand(id, body.scans, staffUserId),
    );
  }

  /** Le compté d'un article à une adresse, à la main : il remplace ce que les lectures avaient donné. */
  @Post(":id/counted")
  @HttpCode(204)
  @Idempotent("clé `(inventaire, saisie)` : un compté renvoyé ne relit pas le solde")
  async setCounted(
    @Param("id") id: string,
    @Body(new ZodBody(countedLineSchema)) body: CountedLineBody,
    @StaffUserId() staffUserId: string,
  ): Promise<void> {
    await this.commands.execute<SetCountedLineCommand, void>(
      new SetCountedLineCommand(
        ...([id, body.entryId, body.binId, body.sku, body.counted, staffUserId] as const),
        body.ageSeconds,
      ),
    );
  }

  /** Remet une ligne à compter depuis zéro. */
  @Post(":id/recount")
  @HttpCode(204)
  @Idempotent("clé `(inventaire, saisie)` : un renvoi n'efface pas le nouveau comptage")
  async recount(
    @Param("id") id: string,
    @Body(new ZodBody(recountSchema)) body: RecountBody,
    @StaffUserId() staffUserId: string,
  ): Promise<void> {
    await this.commands.execute<RecountLineCommand, void>(
      new RecountLineCommand(id, body.entryId, body.binId, body.sku, staffUserId),
    );
  }

  @Post(":id/scans/:scanId/dismiss")
  @HttpCode(204)
  @Idempotent("pose un état : une lecture déjà écartée n'attend plus rien (404)")
  async dismissScan(
    @Param("id") id: string,
    @Param("scanId") scanId: string,
    @StaffUserId() staffUserId: string,
  ): Promise<void> {
    await this.commands.execute<DismissCountScanCommand, void>(
      new DismissCountScanCommand(id, scanId, staffUserId),
    );
  }

  /** Validé, ou à faire approuver : relire l'inventaire le dit. */
  @Post(":id/finish")
  @HttpCode(204)
  @Idempotent("un inventaire terminé ne se termine pas deux fois : le rejeu est refusé (409)")
  async finish(
    @Param("id") id: string,
    @Body(new ZodBody(finishCountSchema)) body: FinishCountBody,
    @StaffUserId() staffUserId: string,
  ): Promise<void> {
    await this.commands.execute<FinishStockCountCommand, void>(
      new FinishStockCountCommand(id, body.missingIsAbsent, staffUserId),
    );
  }

  @Post(":id/cancel")
  @HttpCode(204)
  @Idempotent("un inventaire abandonné ne s'abandonne pas deux fois : le rejeu est refusé (409)")
  async cancel(@Param("id") id: string): Promise<void> {
    await this.commands.execute<CancelStockCountCommand, void>(new CancelStockCountCommand(id));
  }
}
