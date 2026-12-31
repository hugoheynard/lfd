import {
  type ManualInvoicingCreatedView,
  classifyManualInvoicePayloadSchema,
  creditManualInvoicePayloadSchema,
  issueManualInvoicePayloadSchema,
  manualInvoicesQuerySchema,
  manualOnAccountTermsQuerySchema,
  previewManualInvoicePayloadSchema,
  type ClassifyManualInvoicePayload,
  type CreditManualInvoicePayload,
  type IssueManualInvoicePayload,
  type ManualInvoiceCalculationView,
  type ManualInvoiceDetailView,
  type ManualInvoicesQuery,
  type ManualInvoicesView,
  type ManualOnAccountTermsQuery,
  type ManualOnAccountTermsView,
  type PreviewManualInvoicePayload,
} from "@lfd/backoffice-contracts";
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

import type { InvoiceDocument } from "../../../../invoicing/channels/documents/index.js";
import {
  AdminSurface,
  RequirePermission,
} from "../../../../platform/auth/admin-surface.decorator.js";
import { StaffUserId } from "../../../../platform/auth/staff.decorator.js";
import { Idempotent } from "../../../../platform/shared/http/idempotent.decorator.js";
import { IntentKey } from "../../../../platform/shared/http/intent-key.decorator.js";
import { ZodBody, ZodQuery } from "../../../../platform/shared/http/zod-body.pipe.js";
import { ClassifyManualInvoiceCommand } from "../application/commands/classify-manual-invoice.command.js";
import { CreditManualInvoiceCommand } from "../application/commands/credit-manual-invoice.command.js";
import { IssueManualInvoiceCommand } from "../application/commands/issue-manual-invoice.command.js";
import { SendManualInvoiceNoticeCommand } from "../application/commands/send-manual-invoice-notice.command.js";
import { GetManualInvoiceDocumentQuery } from "../application/queries/get-manual-invoice-document.query.js";
import { GetManualInvoiceQuery } from "../application/queries/get-manual-invoice.query.js";
import { GetManualOnAccountTermsQuery } from "../application/queries/get-manual-on-account-terms.query.js";
import { ListManualInvoicesQuery } from "../application/queries/list-manual-invoices.query.js";
import { PreviewManualInvoiceQuery } from "../application/queries/preview-manual-invoice.query.js";
import { invoicePdfResponse } from "../../http/invoice-pdf-response.js";
import { AgentRead } from "../../../../platform/agent-reads/agent-read.decorator.js";

/** Surface **staff** de la facture libre (`plan-facture-libre.md`, § 2.7). */
@Controller("admin/accounting/manual-invoices")
@AdminSurface("manual_invoices")
export class AdminManualInvoicesController {
  constructor(
    private readonly commands: CommandBus,
    private readonly queries: QueryBus,
  ) {}

  /** Les factures libres et leurs avoirs, par société, période, acheteur et activité. */
  @Get()
  @AgentRead("Les factures libres et leurs avoirs, par société, période, acheteur ou activité")
  list(
    @Query(new ZodQuery(manualInvoicesQuerySchema)) filters: ManualInvoicesQuery,
  ): Promise<ManualInvoicesView> {
    return this.queries.execute<ListManualInvoicesQuery, ManualInvoicesView>(
      new ListManualInvoicesQuery(filters),
    );
  }

  /**
   * Le calcul d'une saisie — lignes, remises, frais, ventilation, totaux —
   * ou le refus nommé que l'émission opposerait. Une lecture : un `POST`
   * parce que la saisie voyage dans le corps.
   */
  @Post("preview")
  @Idempotent("calcul pur en POST : rend les montants de la saisie, n'écrit rien")
  @HttpCode(HttpStatus.OK)
  @RequirePermission("manual_invoices:read")
  preview(
    @Body(new ZodBody(previewManualInvoicePayloadSchema)) payload: PreviewManualInvoicePayload,
  ): Promise<ManualInvoiceCalculationView> {
    return this.queries.execute<PreviewManualInvoiceQuery, ManualInvoiceCalculationView>(
      new PreviewManualInvoiceQuery(payload),
    );
  }

  /** Ce que « Au compte » fera pour ce client : son moyen, la date, ou le refus. */
  @Get("on-account-terms")
  @AgentRead(
    "Ce que « Au compte » ferait pour un client sur une facture libre : son moyen, le jour du prélèvement, ou le refus",
  )
  onAccountTerms(
    @Query(new ZodQuery(manualOnAccountTermsQuerySchema)) query: ManualOnAccountTermsQuery,
  ): Promise<ManualOnAccountTermsView> {
    return this.queries.execute<GetManualOnAccountTermsQuery, ManualOnAccountTermsView>(
      new GetManualOnAccountTermsQuery(query.legalEntityId, query.companyId),
    );
  }

  /** Une facture libre, ses avoirs et son calcul figé ; `404` pour une pièce de bons. */
  @Get(":invoiceId")
  @AgentRead("Une facture libre, ses avoirs et le détail de son calcul")
  detail(@Param("invoiceId") invoiceId: string): Promise<ManualInvoiceDetailView> {
    return this.queries.execute<GetManualInvoiceQuery, ManualInvoiceDetailView>(
      new GetManualInvoiceQuery(invoiceId),
    );
  }

  /**
   * Le PDF/A-3 Factur-X rangé d'une facture libre ou d'un de ses avoirs,
   * sous ce droit-ci : une pièce de bons répond 404. 404 nommé tant que le
   * rendu n'est pas fait. `attachment` toujours — une facture se garde.
   */
  @Get(":invoiceId/pdf")
  async document(
    @Param("invoiceId") invoiceId: string,
    @Res({ passthrough: true }) response: Response,
  ): Promise<StreamableFile> {
    const document = await this.queries.execute<GetManualInvoiceDocumentQuery, InvoiceDocument>(
      new GetManualInvoiceDocumentQuery(invoiceId),
    );
    return invoicePdfResponse(document, response);
  }

  /**
   * « Envoyer la facture » : fait partir l'e-mail retenu d'une facture libre
   * émise en envoi manuel. Par intention : un double clic ne l'envoie qu'une
   * fois. Refus nommés : personne à qui l'envoyer, déjà envoyée (409).
   */
  @Post(":invoiceId/notice")
  @HttpCode(HttpStatus.NO_CONTENT)
  async sendNotice(
    @Param("invoiceId") invoiceId: string,
    @StaffUserId() staffUserId: string,
    @IntentKey() intentKey: string,
  ): Promise<void> {
    await this.commands.execute<SendManualInvoiceNoticeCommand, void>(
      new SendManualInvoiceNoticeCommand(invoiceId, staffUserId, intentKey),
    );
  }

  /**
   * Émet une facture libre et rend son identifiant. Par intention : un double
   * clic n'émet qu'une facture. Les refus sont nommés (400, 404, 409).
   */
  @Post()
  @HttpCode(HttpStatus.CREATED)
  async issue(
    @Body(new ZodBody(issueManualInvoicePayloadSchema)) payload: IssueManualInvoicePayload,
    @StaffUserId() staffUserId: string,
    @IntentKey() intentKey: string,
  ): Promise<ManualInvoicingCreatedView> {
    const id = await this.commands.execute<IssueManualInvoiceCommand, string>(
      new IssueManualInvoiceCommand(payload, staffUserId, intentKey),
    );
    return { id };
  }

  /**
   * Range la facture et ses avoirs sous une activité, ou les tient hors
   * circuits. `409` : déjà dans un fichier d'export, ou réglée par un lien.
   */
  @Post(":invoiceId/activity")
  @HttpCode(HttpStatus.NO_CONTENT)
  async classify(
    @Param("invoiceId") invoiceId: string,
    @Body(new ZodBody(classifyManualInvoicePayloadSchema)) payload: ClassifyManualInvoicePayload,
    @StaffUserId() staffUserId: string,
    @IntentKey() intentKey: string,
  ): Promise<void> {
    await this.commands.execute<ClassifyManualInvoiceCommand, void>(
      new ClassifyManualInvoiceCommand(invoiceId, payload.activityId, staffUserId, intentKey),
    );
  }

  /**
   * Émet l'avoir d'une facture libre — un montant TTC (`amountCents`) ou
   * l'avoir total (`total: true`), et son motif imprimé — et rend son
   * identifiant. Par intention : un double clic n'émet qu'un avoir. Les
   * refus sont nommés (400, 404, 409).
   */
  @Post(":invoiceId/credit-notes")
  @HttpCode(HttpStatus.CREATED)
  async credit(
    @Param("invoiceId") invoiceId: string,
    @Body(new ZodBody(creditManualInvoicePayloadSchema)) payload: CreditManualInvoicePayload,
    @StaffUserId() staffUserId: string,
    @IntentKey() intentKey: string,
  ): Promise<ManualInvoicingCreatedView> {
    const id = await this.commands.execute<CreditManualInvoiceCommand, string>(
      new CreditManualInvoiceCommand(invoiceId, payload, staffUserId, intentKey),
    );
    return { id };
  }
}
