import { Controller, Get, HttpCode, HttpStatus, Param, Post } from "@nestjs/common";
import { CommandBus, QueryBus } from "@nestjs/cqrs";

import { AgentRead } from "../../../../platform/agent-reads/agent-read.decorator.js";
import { AdminSurface } from "../../../../platform/auth/admin-surface.decorator.js";
import { StaffUserId } from "../../../../platform/auth/staff.decorator.js";
import { Idempotent } from "../../../../platform/shared/http/idempotent.decorator.js";
import type { FolieEventInvoiceRefusalView } from "../application/invoice.views.js";
import { ListInvoiceRefusalsQuery } from "../application/list-invoice-refusals.js";
import { RetryPurchaseInvoiceCommand } from "../application/retry-purchase-invoice.js";

/**
 * **Les factures des commandes** (`plan-e5.md`, § 7 et § 12.5), sous
 * `/folie-event/admin` et le droit du programme : « Factures à reprendre »
 * d'un événement, et la reprise d'une commande. Le mur entre sociétés : une
 * commande ou un événement d'une autre société répond 404.
 */
@Controller("admin")
@AdminSurface("folie_event_programme")
export class AdminPurchaseInvoicesController {
  constructor(
    private readonly commands: CommandBus,
    private readonly queries: QueryBus,
  ) {}

  @Get("events/:id/invoice-refusals")
  @AgentRead(
    "Les commandes payées d'un événement de Folie Events dont la facture a été refusée, ce qui manque et le nombre d'essais",
  )
  refusals(
    @Param("id") id: string,
    @StaffUserId() staffUserId: string,
  ): Promise<readonly FolieEventInvoiceRefusalView[]> {
    return this.queries.execute<ListInvoiceRefusalsQuery, readonly FolieEventInvoiceRefusalView[]>(
      new ListInvoiceRefusalsQuery(id, staffUserId),
    );
  }

  /** Redemande la facture d'une commande, une fois la fiche corrigée. */
  @Post("purchases/:id/invoice")
  @Idempotent(
    "par nature : une commande a une facture au plus (purchase_invoice) ; rejouée après l'émission, elle ne refait rien",
  )
  @HttpCode(HttpStatus.NO_CONTENT)
  async retry(@Param("id") id: string, @StaffUserId() staffUserId: string): Promise<void> {
    await this.commands.execute<RetryPurchaseInvoiceCommand, void>(
      new RetryPurchaseInvoiceCommand(id, staffUserId),
    );
  }
}
