import {
  type ManualInvoicingCreatedView,
  creditManualInvoicePayloadSchema,
  issueManualInvoicePayloadSchema,
  manualInvoicesQuerySchema,
  previewManualInvoicePayloadSchema,
  type CreditManualInvoicePayload,
  type IssueManualInvoicePayload,
  type ManualInvoiceCalculationView,
  type ManualInvoiceDetailView,
  type ManualInvoicesQuery,
  type ManualInvoicesView,
  type PreviewManualInvoicePayload,
} from "@lfd/backoffice-contracts";
import { Body, Controller, Get, HttpCode, HttpStatus, Param, Post, Query } from "@nestjs/common";
import { CommandBus, QueryBus } from "@nestjs/cqrs";

import {
  AdminSurface,
  RequirePermission,
} from "../../../../platform/auth/admin-surface.decorator.js";
import { StaffUserId } from "../../../../platform/auth/staff.decorator.js";
import { Idempotent } from "../../../../platform/shared/http/idempotent.decorator.js";
import { IntentKey } from "../../../../platform/shared/http/intent-key.decorator.js";
import { ZodBody, ZodQuery } from "../../../../platform/shared/http/zod-body.pipe.js";
import { CreditManualInvoiceCommand } from "../application/commands/credit-manual-invoice.command.js";
import { IssueManualInvoiceCommand } from "../application/commands/issue-manual-invoice.command.js";
import { GetManualInvoiceQuery } from "../application/queries/get-manual-invoice.query.js";
import { ListManualInvoicesQuery } from "../application/queries/list-manual-invoices.query.js";
import { PreviewManualInvoiceQuery } from "../application/queries/preview-manual-invoice.query.js";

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

  /** Une facture libre, ses avoirs et son calcul figé ; `404` pour une pièce de bons. */
  @Get(":invoiceId")
  detail(@Param("invoiceId") invoiceId: string): Promise<ManualInvoiceDetailView> {
    return this.queries.execute<GetManualInvoiceQuery, ManualInvoiceDetailView>(
      new GetManualInvoiceQuery(invoiceId),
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
