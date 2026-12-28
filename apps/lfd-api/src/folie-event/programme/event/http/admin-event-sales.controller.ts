import type {
  FolieEventCardAccountsView,
  FolieEventPriceHistoryView,
  FolieEventPublicationGapsView,
  FolieEventRevenueSimulationView,
} from "@lfd/backoffice-contracts";
import { Body, Controller, Get, HttpCode, Param, Put } from "@nestjs/common";
import { CommandBus, QueryBus } from "@nestjs/cqrs";

import { AgentRead } from "../../../../platform/agent-reads/agent-read.decorator.js";
import { AdminSurface } from "../../../../platform/auth/admin-surface.decorator.js";
import { StaffUserId } from "../../../../platform/auth/staff.decorator.js";
import { Idempotent } from "../../../../platform/shared/http/idempotent.decorator.js";
import { ZodBody } from "../../../../platform/shared/http/zod-body.pipe.js";
import { GetEventCardAccountsQuery } from "../application/get-event-card-accounts.js";
import { GetPriceHistoryQuery } from "../application/get-price-history.js";
import { GetPublicationGapsQuery } from "../application/get-publication-gaps.js";
import { SetBuyerRefundHoursCommand } from "../application/set-buyer-refund-hours.js";
import { SetEventPaymentCommand } from "../application/set-event-payment.js";
import { SetTicketTypePriceStepsCommand } from "../application/set-ticket-type-price-steps.js";
import { SetResaleSettingsCommand } from "../application/set-resale-settings.js";
import { SetTransferRulesCommand } from "../application/set-transfer-rules.js";
import { SimulateRevenueQuery } from "../application/simulate-revenue.js";
import {
  buyerRefundSchema,
  eventPaymentSchema,
  priceStepsSchema,
  resaleSchema,
  transferRulesSchema,
  type BuyerRefundBody,
  type EventPaymentBody,
  type PriceStepsBody,
  type ResaleBody,
  type TransferRulesBody,
} from "./event-sales-payloads.js";

/**
 * Le prix d'un événement : comment il se paie, l'échelle de chaque tarif, et la
 * recette si tout se vend (`plan-e4.md`, § 5.1 et § 5.5). Rien ne s'y vend.
 * Adresse : `/folie-event/admin/events`.
 */
@Controller("admin/events")
@AdminSurface("folie_event_programme")
export class AdminEventSalesController {
  constructor(
    private readonly commands: CommandBus,
    private readonly queries: QueryBus,
  ) {}

  @Get(":id/revenue-simulation")
  @AgentRead("La recette d'un événement de Folie Events si tout se vend, tarif par tarif")
  revenueSimulation(
    @Param("id") id: string,
    @StaffUserId() staffUserId: string,
  ): Promise<FolieEventRevenueSimulationView> {
    return this.queries.execute<SimulateRevenueQuery, FolieEventRevenueSimulationView>(
      new SimulateRevenueQuery(id, staffUserId),
    );
  }

  @Get(":id/price-history")
  @AgentRead(
    "L'historique des prix d'un événement de Folie Events : quel prix, avant, après, quand et par qui",
  )
  priceHistory(
    @Param("id") id: string,
    @StaffUserId() staffUserId: string,
  ): Promise<FolieEventPriceHistoryView> {
    return this.queries.execute<GetPriceHistoryQuery, FolieEventPriceHistoryView>(
      new GetPriceHistoryQuery(id, staffUserId),
    );
  }

  @Get(":id/card-accounts")
  @AgentRead(
    "Les comptes de carte prêts à encaisser pour la société d'un événement de Folie Events",
  )
  cardAccounts(
    @Param("id") id: string,
    @StaffUserId() staffUserId: string,
  ): Promise<FolieEventCardAccountsView> {
    return this.queries.execute<GetEventCardAccountsQuery, FolieEventCardAccountsView>(
      new GetEventCardAccountsQuery(id, staffUserId),
    );
  }

  @Get(":id/publication-gaps")
  @AgentRead("Ce qui manque à un événement de Folie Events pour être publié maintenant")
  publicationGaps(
    @Param("id") id: string,
    @StaffUserId() staffUserId: string,
  ): Promise<FolieEventPublicationGapsView> {
    return this.queries.execute<GetPublicationGapsQuery, FolieEventPublicationGapsView>(
      new GetPublicationGapsQuery(id, staffUserId),
    );
  }

  /** Taux de TVA, durée d'une sélection, paiement tardif, moyens et compte. */
  @Put(":id/payment")
  @HttpCode(204)
  @Idempotent("pose des valeurs : rejouée, les mêmes réglages ne s'écrivent ni ne se journalisent")
  async setPayment(
    @Param("id") id: string,
    @Body(new ZodBody(eventPaymentSchema)) body: EventPaymentBody,
    @StaffUserId() staffUserId: string,
  ): Promise<void> {
    const { version, ...payment } = body;
    await this.commands.execute<SetEventPaymentCommand, void>(
      new SetEventPaymentCommand(id, payment, version, staffUserId),
    );
  }

  /** Jusqu'à combien d'heures avant sa séance l'acheteur peut demander un remboursement. */
  @Put(":id/buyer-refund")
  @HttpCode(204)
  @Idempotent("pose une valeur : rejouée, le même délai ne s'écrit ni ne se journalise")
  async setBuyerRefund(
    @Param("id") id: string,
    @Body(new ZodBody(buyerRefundSchema)) body: BuyerRefundBody,
    @StaffUserId() staffUserId: string,
  ): Promise<void> {
    await this.commands.execute<SetBuyerRefundHoursCommand, void>(
      new SetBuyerRefundHoursCommand(id, body.buyerRefundHoursBefore, body.version, staffUserId),
    );
  }

  /** Quels billets se cèdent à quelqu'un d'autre. */
  @Put(":id/transfer")
  @HttpCode(204)
  @Idempotent("pose des valeurs : rejouées, les mêmes règles ne s'écrivent ni ne se journalisent")
  async setTransferRules(
    @Param("id") id: string,
    @Body(new ZodBody(transferRulesSchema)) body: TransferRulesBody,
    @StaffUserId() staffUserId: string,
  ): Promise<void> {
    const { version, ...rules } = body;
    await this.commands.execute<SetTransferRulesCommand, void>(
      new SetTransferRulesCommand(id, rules, version, staffUserId),
    );
  }

  /** Comment les billets payés se revendent : à quel prix, quand, avec quels frais. */
  @Put(":id/resale")
  @HttpCode(204)
  @Idempotent("pose des valeurs : rejouées, les mêmes règles ne s'écrivent ni ne se journalisent")
  async setResale(
    @Param("id") id: string,
    @Body(new ZodBody(resaleSchema)) body: ResaleBody,
    @StaffUserId() staffUserId: string,
  ): Promise<void> {
    const { version, ...settings } = body;
    await this.commands.execute<SetResaleSettingsCommand, void>(
      new SetResaleSettingsCommand(id, settings, version, staffUserId),
    );
  }

  @Put(":id/ticket-types/:ticketTypeId/price-steps")
  @HttpCode(204)
  @Idempotent(
    "pose une échelle : rejouée, les mêmes marches ne s'écrivent pas, et le même prix à la main ne s'empile pas",
  )
  async setPriceSteps(
    @Param("id") id: string,
    @Param("ticketTypeId") ticketTypeId: string,
    @Body(new ZodBody(priceStepsSchema)) body: PriceStepsBody,
    @StaffUserId() staffUserId: string,
  ): Promise<void> {
    await this.commands.execute<SetTicketTypePriceStepsCommand, void>(
      new SetTicketTypePriceStepsCommand(
        id,
        ticketTypeId,
        body.steps,
        body.manualPriceCents,
        body.version,
        staffUserId,
        body.backToLadder,
      ),
    );
  }
}
