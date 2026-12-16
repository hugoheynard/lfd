import { Body, Controller, Get, HttpCode, HttpStatus, Param, Put } from "@nestjs/common";
import { CommandBus, QueryBus } from "@nestjs/cqrs";
import {
  setAutoInvoicingPayloadSchema,
  type AutoInvoicingView,
  type SetAutoInvoicingPayload,
} from "@lfd/backoffice-contracts";

import { AdminSurface } from "../../../platform/auth/admin-surface.decorator.js";
import { StaffUserId } from "../../../platform/auth/staff.decorator.js";
import { IntentKey } from "../../../platform/shared/http/intent-key.decorator.js";
import { ZodBody } from "../../../platform/shared/http/zod-body.pipe.js";
import { SetAutoInvoicingCommand } from "../application/commands/set-auto-invoicing.command.js";
import { ListAutoInvoicingQuery } from "../application/queries/list-auto-invoicing.query.js";
import { AgentRead } from "../../../platform/agent-reads/agent-read.decorator.js";

/**
 * **L'émission automatique des factures** — un réglage par entité émettrice.
 *
 * Même ressource de permission que les réglages de l'entité
 * (`b2b_accounting`, écriture pour basculer) : c'est le droit du bouton
 * « Émettre les factures », et l'automatisme ne fait rien de plus que le
 * presser à 23h55 la veille de chaque clôture.
 */
@Controller("admin/accounting")
@AdminSurface("b2b_accounting")
export class AdminAutoInvoicingController {
  constructor(
    private readonly commands: CommandBus,
    private readonly queries: QueryBus,
  ) {}

  /** Chaque entité en service : son état, son instant d'allumage, sa prochaine émission. */
  @Get("auto-invoicing")
  @AgentRead("L'émission automatique des factures, société émettrice par société émettrice")
  list(): Promise<AutoInvoicingView> {
    return this.queries.execute<ListAutoInvoicingQuery, AutoInvoicingView>(
      new ListAutoInvoicingQuery(),
    );
  }

  /**
   * Allume ou éteint l'émission automatique, par intention (`Idempotency-Key`).
   * Allumer ne rattrape pas le passé : seules les clôtures dont l'émission
   * tombe après l'allumage partent toutes seules.
   */
  @Put("legal-entities/:id/auto-invoicing")
  @HttpCode(HttpStatus.NO_CONTENT)
  async setAutoInvoicing(
    @Param("id") id: string,
    @Body(new ZodBody(setAutoInvoicingPayloadSchema)) payload: SetAutoInvoicingPayload,
    @StaffUserId() staffUserId: string,
    @IntentKey() intentKey: string,
  ): Promise<void> {
    await this.commands.execute<SetAutoInvoicingCommand, void>(
      new SetAutoInvoicingCommand(id, payload.enabled, staffUserId, intentKey),
    );
  }
}
