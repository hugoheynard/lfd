import type {
  IssueMonthlyInvoicesPayload,
  MonthlyInvoiceReportView,
  MonthlyInvoicesView,
} from "@lfd/backoffice-contracts";
import { Body, Controller, Get, HttpCode, Post, Query } from "@nestjs/common";
import { CommandBus, QueryBus } from "@nestjs/cqrs";
import { z } from "zod";

import { AdminSurface } from "../../../platform/auth/admin-surface.decorator.js";
import { ZodBody, ZodQuery } from "../../../platform/shared/http/zod-body.pipe.js";
import { IssueMonthlyInvoicesCommand } from "../application/commands/issue-monthly-invoices.command.js";
import { GetMonthlyInvoicesQuery } from "../application/queries/get-monthly-invoices.query.js";
import type { MonthlyInvoiceReport } from "../domain/services/monthly-invoice-report.js";
import { Idempotent } from "../../../platform/shared/http/idempotent.decorator.js";
import { idFilter } from "../../../platform/shared/http/query-filters.js";
import { AgentRead } from "../../../platform/agent-reads/agent-read.decorator.js";

/**
 * La FORME du bouton seulement : l'instant est-il une clôture de l'entité,
 * est-elle passée, l'entité facture-t-elle — c'est la commande qui le dit. Ici et pas dans
 * `@lfd/contracts` : une valeur de plus dans le paquet exécuté par les fronts
 * pour un seul lecteur.
 */
const issueMonthlyInvoicesPayloadSchema = z.strictObject({
  legalEntityId: z.string().min(1),
  periodClosesAt: z.iso.datetime(),
});

const entityFilters = z.strictObject({ legalEntityId: idFilter });

/**
 * Surface **staff** de la facture par période (clôture du rythme de l'entité, R3) (plan `facture-emise.md`) : `GET` lit, `POST` émet (`b2b_accounting:write`) — la même
 * commande que le passage automatique.
 */
@Controller("admin/accounting/monthly-invoices")
@AdminSurface("b2b_accounting")
export class AdminMonthlyInvoicesController {
  constructor(
    private readonly queries: QueryBus,
    private readonly commands: CommandBus,
  ) {}

  @Get()
  @AgentRead("Les factures de la dernière clôture d'une société émettrice, émises ou à émettre")
  month(
    @Query(new ZodQuery(entityFilters)) filters: z.infer<typeof entityFilters>,
  ): Promise<MonthlyInvoicesView> {
    return this.queries.execute<GetMonthlyInvoicesQuery, MonthlyInvoicesView>(
      new GetMonthlyInvoicesQuery(filters.legalEntityId),
    );
  }

  /** « Émettre les factures du 1er au 30 septembre ». Rejouable : une facture émise (payeur × mandat) ne l'est pas deux fois. */
  @Post()
  @HttpCode(200)
  @Idempotent(
    "par sa propre clé : un bon n'est facturé qu'une fois (index invoice_order_invoiced_once) et le plan saute les groupes déjà facturés ; un refus identique déjà rangé n'est ni réécrit ni rejournalisé",
  )
  issue(
    @Body(new ZodBody(issueMonthlyInvoicesPayloadSchema)) payload: IssueMonthlyInvoicesPayload,
  ): Promise<MonthlyInvoiceReportView> {
    return this.commands.execute<IssueMonthlyInvoicesCommand, MonthlyInvoiceReport>(
      new IssueMonthlyInvoicesCommand(payload.legalEntityId, payload.periodClosesAt),
    );
  }
}
