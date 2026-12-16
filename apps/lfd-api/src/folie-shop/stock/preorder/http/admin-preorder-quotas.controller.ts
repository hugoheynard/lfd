import { Body, Controller, Get, HttpCode, Param, Post, Put } from "@nestjs/common";
import { CommandBus, QueryBus } from "@nestjs/cqrs";

import { AgentRead } from "../../../../platform/agent-reads/agent-read.decorator.js";
import { AdminSurface } from "../../../../platform/auth/admin-surface.decorator.js";
import { Idempotent } from "../../../../platform/shared/http/idempotent.decorator.js";
import { ZodBody } from "../../../../platform/shared/http/zod-body.pipe.js";
import { ClosePreorderQuotaCommand } from "../application/close-preorder-quota.js";
import {
  ListPreorderQuotasQuery,
  type PreorderQuotaView,
} from "../application/list-preorder-quotas.js";
import { SetPreorderCapCommand } from "../application/set-preorder-cap.js";
import { preorderCapSchema, type PreorderCapBody } from "./preorder-payloads.js";

/**
 * **Les contingents de précommande** (`plan-stock.md`, § 7.2) : combien la
 * boutique en ligne peut vendre de ce qui arrive.
 *
 * Monté sous `/folie-shop` : `/folie-shop/admin/stock/preorder-quotas`.
 * Précommander n'est pas ici : c'est la boutique qui le fait, par la porte du stock.
 */
@Controller("admin/stock/preorder-quotas")
@AdminSurface("folie_shop_stock")
export class AdminPreorderQuotasController {
  constructor(
    private readonly commands: CommandBus,
    private readonly queries: QueryBus,
  ) {}

  @Get()
  @AgentRead("Les précommandes ouvertes de la Folie Shop : combien, qui attend, et ce qui arrive")
  list(): Promise<readonly PreorderQuotaView[]> {
    return this.queries.execute<ListPreorderQuotasQuery, readonly PreorderQuotaView[]>(
      new ListPreorderQuotasQuery(),
    );
  }

  /** Ouvre, relève ou baisse. `cap` : le plafond voulu, pièces déjà précommandées comprises. */
  @Put(":locationId/:sku")
  @HttpCode(204)
  @Idempotent("pose un état : le même plafond renvoyé ne s'écrit pas")
  async setCap(
    @Param("locationId") locationId: string,
    @Param("sku") sku: string,
    @Body(new ZodBody(preorderCapSchema)) body: PreorderCapBody,
  ): Promise<void> {
    await this.commands.execute<SetPreorderCapCommand, void>(
      new SetPreorderCapCommand(locationId, sku, body.cap),
    );
  }

  /** Ne vend plus rien d'avance ; les précommandes déjà posées restent à servir. */
  @Post(":locationId/:sku/close")
  @HttpCode(204)
  @Idempotent("pose un état : fermer un contingent fermé ne fait rien")
  async close(@Param("locationId") locationId: string, @Param("sku") sku: string): Promise<void> {
    await this.commands.execute<ClosePreorderQuotaCommand, void>(
      new ClosePreorderQuotaCommand(locationId, sku),
    );
  }
}
