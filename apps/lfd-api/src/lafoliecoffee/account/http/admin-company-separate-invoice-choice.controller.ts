import {
  type SeparateInvoiceChoiceView,
  type SetSeparateInvoiceChoicePayload,
  setSeparateInvoiceChoicePayloadSchema,
} from "@lfd/contracts";
import { Body, Controller, Get, HttpCode, HttpStatus, Param, Put } from "@nestjs/common";
import { CommandBus, QueryBus } from "@nestjs/cqrs";

import { AgentRead } from "../../../platform/agent-reads/agent-read.decorator.js";
import { AdminSurface } from "../../../platform/auth/admin-surface.decorator.js";
import { StaffUserId } from "../../../platform/auth/staff.decorator.js";
import { Idempotent } from "../../../platform/shared/http/idempotent.decorator.js";
import { ZodBody } from "../../../platform/shared/http/zod-body.pipe.js";
import { SetSeparateInvoiceChoiceCommand } from "../application/commands/set-separate-invoice-choice.command.js";
import { GetSeparateInvoiceChoiceQuery } from "../application/queries/get-separate-invoice-choice.query.js";

/**
 * **« Ce client peut demander une facture à part »**, sur la fiche client
 * (`documentation/comptabilite/facturation/plan-facturer-une-commande-a-part.md`,
 * § 4.5). Même surface et même droit (`b2b_companies`, lecture et écriture) que
 * la référence de commande ({@link AdminCompanyExternalOrderNumberController}).
 */
@Controller("admin/companies")
@AdminSurface("b2b_companies")
export class AdminCompanySeparateInvoiceChoiceController {
  constructor(
    private readonly commands: CommandBus,
    private readonly queries: QueryBus,
  ) {}

  /** Le réglage de la société, et le principal qui la paie ; `404` : inconnue. */
  @Get(":companyId/separate-invoice-choice")
  @AgentRead("Si un client peut demander une facture à part, et le principal qui paie ses factures")
  read(@Param("companyId") companyId: string): Promise<SeparateInvoiceChoiceView> {
    return this.queries.execute<GetSeparateInvoiceChoiceQuery, SeparateInvoiceChoiceView>(
      new GetSeparateInvoiceChoiceQuery(companyId),
    );
  }

  /**
   * Ouvre ou ferme le choix ; `204`. `409` `separate_invoice.paid_by_principal` :
   * l'ouvrir sur un site payé par son principal, qui est nommé.
   * `409` `separate_invoice.in_house` : l'ouvrir sur un de nos restaurants.
   */
  @Put(":companyId/separate-invoice-choice")
  @HttpCode(HttpStatus.NO_CONTENT)
  @Idempotent(
    "état posé : rejoué, le réglage relu est déjà dans l'état demandé, l'agrégat ne change rien et rien n'est journalisé",
  )
  async set(
    @Param("companyId") companyId: string,
    @StaffUserId() staffUserId: string,
    @Body(new ZodBody(setSeparateInvoiceChoicePayloadSchema))
    payload: SetSeparateInvoiceChoicePayload,
  ): Promise<void> {
    await this.commands.execute<SetSeparateInvoiceChoiceCommand, void>(
      new SetSeparateInvoiceChoiceCommand(companyId, staffUserId, payload.enabled),
    );
  }
}
