import { type IssuedInvoiceView, type IssuedInvoicesView } from "@lfd/contracts";
import {
  invoiceRecapArchiveQuerySchema,
  invoiceRecapQuerySchema,
  type InvoiceRecapArchiveQuery,
  type InvoiceRecapQuery,
  type InvoiceRecapView,
} from "@lfd/backoffice-contracts";
import {
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Query,
  Res,
  StreamableFile,
} from "@nestjs/common";
import { CommandBus, QueryBus } from "@nestjs/cqrs";
import type { Response } from "express";

import { AdminSurface } from "../../../platform/auth/admin-surface.decorator.js";
import { StaffUserId } from "../../../platform/auth/staff.decorator.js";
import { IntentKey } from "../../../platform/shared/http/intent-key.decorator.js";
import { ZodQuery } from "../../../platform/shared/http/zod-body.pipe.js";
import { ResendInvoiceNoticeCommand } from "../application/commands/resend-invoice-notice.command.js";
import type { InvoiceArchive } from "../application/invoice-archive-support.js";
import {
  ExportInvoiceRecapArchiveQuery,
  GetInvoiceRecapQuery,
  GetIssuedInvoiceQuery,
  ListCompanyInvoicesQuery,
} from "../application/queries/issued-invoice-queries.js";
import { invoiceArchiveResponse } from "./invoice-pdf-response.js";
import { AgentRead } from "../../../platform/agent-reads/agent-read.decorator.js";

/**
 * Surface **staff** des factures émises (E6) : la liste d'une société pour
 * l'onglet « Facturation » de sa fiche, et une pièce pour la comptabilité.
 * Lectures sous `b2b_accounting:read` ; le renvoi de l'e-mail « Votre
 * facture » (E6, suite (b)) sous `b2b_accounting:write`, déduit du verbe.
 */
@Controller("admin")
@AdminSurface("b2b_accounting")
export class AdminIssuedInvoicesController {
  constructor(
    private readonly queries: QueryBus,
    private readonly commands: CommandBus,
  ) {}

  /** Renvoie « Votre facture » aux destinataires d'aujourd'hui ; 409 nommé si rien n'est parti. */
  @Post("accounting/invoices/:invoiceId/resend-notice")
  @HttpCode(HttpStatus.NO_CONTENT)
  async resendNotice(
    @Param("invoiceId") invoiceId: string,
    @StaffUserId() staffUserId: string,
    @IntentKey() intentKey: string,
  ): Promise<void> {
    await this.commands.execute<ResendInvoiceNoticeCommand, void>(
      new ResendInvoiceNoticeCommand(invoiceId, staffUserId, intentKey),
    );
  }

  /** Le zip `factures-AAMM.zip` des pièces cochées : entier, ou un refus qui les nomme. */
  @Get("accounting/invoice-recap/archive")
  async recapArchive(
    @Query(new ZodQuery(invoiceRecapArchiveQuerySchema)) query: InvoiceRecapArchiveQuery,
    @Res({ passthrough: true }) response: Response,
  ): Promise<StreamableFile> {
    const archive = await this.queries.execute<ExportInvoiceRecapArchiveQuery, InvoiceArchive>(
      new ExportInvoiceRecapArchiveQuery(query.month, query.ids),
    );
    return invoiceArchiveResponse(archive, response);
  }

  @Get("companies/:companyId/invoices")
  @AgentRead("Les factures et avoirs d'un client")
  ofCompany(@Param("companyId") companyId: string): Promise<IssuedInvoicesView> {
    return this.queries.execute<ListCompanyInvoicesQuery, IssuedInvoicesView>(
      new ListCompanyInvoicesQuery(companyId),
    );
  }

  /** Le récapitulatif des pièces émises sur un mois : toutes les sociétés, ou une seule. */
  @Get("accounting/invoice-recap")
  @AgentRead("Le récapitulatif des factures et avoirs émis sur un mois, toutes sociétés")
  recap(
    @Query(new ZodQuery(invoiceRecapQuerySchema)) query: InvoiceRecapQuery,
  ): Promise<InvoiceRecapView> {
    return this.queries.execute<GetInvoiceRecapQuery, InvoiceRecapView>(
      new GetInvoiceRecapQuery(query.month, query.legalEntityId ?? null),
    );
  }

  @Get("accounting/invoices/:invoiceId")
  @AgentRead("Une facture ou un avoir émis, en détail")
  read(@Param("invoiceId") invoiceId: string): Promise<IssuedInvoiceView> {
    return this.queries.execute<GetIssuedInvoiceQuery, IssuedInvoiceView>(
      new GetIssuedInvoiceQuery(invoiceId),
    );
  }
}
