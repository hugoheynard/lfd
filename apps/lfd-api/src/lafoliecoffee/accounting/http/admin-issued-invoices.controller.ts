import {
  declareInvoicePaymentPayloadSchema,
  type DeclareInvoicePaymentPayload,
  invoiceRecapArchiveQuerySchema,
  invoiceRecapQuerySchema,
  recordInvoiceDownloadsPayloadSchema,
  type InvoiceRecapArchiveQuery,
  type InvoiceRecapQuery,
  type RecordInvoiceDownloadsPayload,
  type InvoiceRecapView,
  type IssuedInvoiceView,
  type IssuedInvoicesView,
} from "@lfd/contracts";
import {
  Body,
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
import { ZodBody, ZodQuery } from "../../../platform/shared/http/zod-body.pipe.js";
import { DeclareInvoicePaymentCommand } from "../application/commands/declare-invoice-payment.command.js";
import { RecordInvoiceDownloadCommand } from "../application/commands/record-invoice-download.command.js";
import { ResendInvoiceNoticeCommand } from "../application/commands/resend-invoice-notice.command.js";
import type { InvoiceArchive } from "../application/invoice-archive-support.js";
import type { InvoiceDocument } from "../application/invoice-document-support.js";
import {
  ExportInvoiceRecapArchiveQuery,
  GetInvoiceRecapQuery,
  GetIssuedInvoiceDocumentQuery,
  GetIssuedInvoiceQuery,
  ListCompanyInvoicesQuery,
} from "../application/queries/issued-invoice-queries.js";
import { invoiceArchiveResponse, invoicePdfResponse } from "./invoice-pdf-response.js";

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

  /** « J'ai téléchargé ces PDF » : une ligne par pièce au journal, une fois par intention. */
  @Post("accounting/invoice-downloads")
  @HttpCode(HttpStatus.NO_CONTENT)
  async recordDownloads(
    @Body(new ZodBody(recordInvoiceDownloadsPayloadSchema)) payload: RecordInvoiceDownloadsPayload,
    @StaffUserId() staffUserId: string,
    @IntentKey() intentKey: string,
  ): Promise<void> {
    await this.commands.execute<RecordInvoiceDownloadCommand, void>(
      new RecordInvoiceDownloadCommand(payload.invoiceIds, staffUserId, intentKey),
    );
  }

  /** « Impayée » / « payée » : un geste de plus au registre, jamais un état réécrit. */
  @Post("accounting/invoices/:invoiceId/payment-declarations")
  @HttpCode(HttpStatus.NO_CONTENT)
  async declarePayment(
    @Param("invoiceId") invoiceId: string,
    @Body(new ZodBody(declareInvoicePaymentPayloadSchema)) payload: DeclareInvoicePaymentPayload,
    @StaffUserId() staffUserId: string,
    @IntentKey() intentKey: string,
  ): Promise<void> {
    await this.commands.execute<DeclareInvoicePaymentCommand, void>(
      new DeclareInvoicePaymentCommand(invoiceId, payload.state, staffUserId, intentKey),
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
  ofCompany(@Param("companyId") companyId: string): Promise<IssuedInvoicesView> {
    return this.queries.execute<ListCompanyInvoicesQuery, IssuedInvoicesView>(
      new ListCompanyInvoicesQuery(companyId),
    );
  }

  /** Le récapitulatif des pièces émises sur un mois, toutes sociétés. */
  @Get("accounting/invoice-recap")
  recap(
    @Query(new ZodQuery(invoiceRecapQuerySchema)) query: InvoiceRecapQuery,
  ): Promise<InvoiceRecapView> {
    return this.queries.execute<GetInvoiceRecapQuery, InvoiceRecapView>(
      new GetInvoiceRecapQuery(query.month),
    );
  }

  @Get("accounting/invoices/:invoiceId")
  read(@Param("invoiceId") invoiceId: string): Promise<IssuedInvoiceView> {
    return this.queries.execute<GetIssuedInvoiceQuery, IssuedInvoiceView>(
      new GetIssuedInvoiceQuery(invoiceId),
    );
  }

  /** Le PDF/A-3 Factur-X rangé (E3b) : 404 nommé tant que le rendu n'est pas fait. */
  @Get("accounting/invoices/:invoiceId/pdf")
  async document(
    @Param("invoiceId") invoiceId: string,
    @Res({ passthrough: true }) response: Response,
  ): Promise<StreamableFile> {
    const document = await this.queries.execute<GetIssuedInvoiceDocumentQuery, InvoiceDocument>(
      new GetIssuedInvoiceDocumentQuery(invoiceId),
    );
    return invoicePdfResponse(document, response);
  }
}
