import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, Put } from "@nestjs/common";
import { CommandBus, QueryBus } from "@nestjs/cqrs";
import {
  setPayerCardInvoicingPayloadSchema,
  type PayerCardInvoicingView,
  type SetPayerCardInvoicingPayload,
} from "@lfd/backoffice-contracts";

import { AgentRead } from "../../../platform/agent-reads/agent-read.decorator.js";
import { AdminSurface } from "../../../platform/auth/admin-surface.decorator.js";
import { StaffUserId } from "../../../platform/auth/staff.decorator.js";
import { Idempotent } from "../../../platform/shared/http/idempotent.decorator.js";
import { ZodBody } from "../../../platform/shared/http/zod-body.pipe.js";
import { CancelPayerCardInvoicingCommand } from "../application/commands/cancel-payer-card-invoicing.command.js";
import { SetPayerCardInvoicingCommand } from "../application/commands/set-payer-card-invoicing.command.js";
import { GetPayerCardInvoicingQuery } from "../application/queries/get-payer-card-invoicing.query.js";

/**
 * **La facture des paiements par carte d'un payeur** — une par commande, ou
 * regroupée par période de son mode (`plan-facture-carte-regroupee.md`,
 * § 3.2, § 3.6), à côté de son mode.
 *
 * Lire et changer : le droit de la surface comptable, celui qui règle le mode
 * de facturation. Un site qui suit son principal se lit (réglage du
 * principal) mais ne se change pas (409) ; un client public n'est pas
 * regroupé (409).
 */
@Controller("admin/accounting/legal-entities")
@AdminSurface("b2b_accounting")
export class AdminPayerCardInvoicingController {
  constructor(
    private readonly commands: CommandBus,
    private readonly queries: QueryBus,
  ) {}

  /** Le réglage en vigueur, depuis quand, et le programmé. */
  @Get(":id/payers/:companyId/card-invoicing")
  @AgentRead(
    "La facture des paiements par carte d'un client : à chaque commande ou regroupée, et le changement programmé",
  )
  async read(
    @Param("id") id: string,
    @Param("companyId") companyId: string,
  ): Promise<PayerCardInvoicingView> {
    return this.queries.execute<GetPayerCardInvoicingQuery, PayerCardInvoicingView>(
      new GetPayerCardInvoicingQuery(id, companyId),
    );
  }

  /**
   * Change le réglage — 409 s'il en est déjà programmé un autre, pendant un
   * changement de mode programmé, pour un site facturé chez un autre ou un
   * client public regroupé ; 400 sans motif.
   */
  @Put(":id/payers/:companyId/card-invoicing")
  @HttpCode(HttpStatus.NO_CONTENT)
  @Idempotent(
    "le même réglage redemandé — déjà en vigueur ou déjà programmé — n'écrit rien (204) : un rejeu ne double pas le segment",
  )
  async change(
    @StaffUserId() staffUserId: string,
    @Param("id") id: string,
    @Param("companyId") companyId: string,
    @Body(new ZodBody(setPayerCardInvoicingPayloadSchema))
    payload: SetPayerCardInvoicingPayload,
  ): Promise<void> {
    await this.commands.execute(
      new SetPayerCardInvoicingCommand(
        id,
        companyId,
        payload.grouping,
        payload.reason,
        staffUserId,
      ),
    );
  }

  /** Annule le réglage programmé — 409 si rien n'est programmé. */
  @Delete(":id/payers/:companyId/card-invoicing/scheduled")
  @HttpCode(HttpStatus.NO_CONTENT)
  @Idempotent(
    "un rejeu ne trouve plus rien de programmé : 409, rien n'est réécrit ni annulé deux fois",
  )
  async cancel(
    @StaffUserId() staffUserId: string,
    @Param("id") id: string,
    @Param("companyId") companyId: string,
  ): Promise<void> {
    await this.commands.execute(new CancelPayerCardInvoicingCommand(id, companyId, staffUserId));
  }
}
