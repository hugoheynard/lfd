import type { RetailSaleRetryView, RetailSalesStateView } from "@lfd/backoffice-contracts";
import { Controller, Get, HttpCode, HttpStatus, Param, Post } from "@nestjs/common";
import { CommandBus, QueryBus } from "@nestjs/cqrs";

import { AgentRead } from "../../../../platform/agent-reads/agent-read.decorator.js";
import { AdminSurface } from "../../../../platform/auth/admin-surface.decorator.js";
import { StaffUserId } from "../../../../platform/auth/staff.decorator.js";
import { IntentKey } from "../../../../platform/shared/http/intent-key.decorator.js";
import { RecordPastRetailSaleCommand } from "../application/commands/record-past-retail-sale.command.js";
import { RetryRetailSaleCommand } from "../application/commands/retry-retail-sale.command.js";
import { GetRetailSalesStateQuery } from "../application/queries/get-retail-sales-state.query.js";

/**
 * Surface **staff** des ventes aux particuliers : où en est chaque société, et
 * les ventes qui n'ont pas pu s'enregistrer.
 */
@Controller("admin/accounting/retail-sales")
@AdminSurface("b2b_accounting")
export class AdminRetailSalesController {
  constructor(
    private readonly queries: QueryBus,
    private readonly commands: CommandBus,
  ) {}

  @Get()
  @AgentRead(
    "Les ventes en ligne aux particuliers : la date de départ de chaque société, et les ventes non enregistrées avec leur raison",
  )
  state(): Promise<RetailSalesStateView> {
    return this.queries.execute<GetRetailSalesStateQuery, RetailSalesStateView>(
      new GetRetailSalesStateQuery(),
    );
  }

  /** « Réessayer » : rejuge la commande, date de départ comprise. `404` : commande inconnue. */
  @Post(":orderId/retry")
  @HttpCode(HttpStatus.OK)
  retry(
    @Param("orderId") orderId: string,
    @StaffUserId() staffUserId: string,
    @IntentKey() intentKey: string,
  ): Promise<RetailSaleRetryView> {
    return this.commands.execute<RetryRetailSaleCommand, RetailSaleRetryView>(
      new RetryRetailSaleCommand(orderId, staffUserId, intentKey),
    );
  }

  /**
   * « Enregistrer la vente passée » : une commande d'avant la date de départ, à sa
   * vraie date. `409` : le refus, nommé, sans rien ranger ; `404` : commande inconnue.
   */
  @Post(":orderId/record-past")
  @HttpCode(HttpStatus.NO_CONTENT)
  async recordPast(
    @Param("orderId") orderId: string,
    @StaffUserId() staffUserId: string,
    @IntentKey() intentKey: string,
  ): Promise<void> {
    await this.commands.execute<RecordPastRetailSaleCommand, void>(
      new RecordPastRetailSaleCommand(orderId, staffUserId, intentKey),
    );
  }
}
