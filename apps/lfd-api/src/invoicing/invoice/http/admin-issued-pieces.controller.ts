import {
  declareInvoicePaymentPayloadSchema,
  invoiceSearchQuerySchema,
  type InvoiceSearchHit,
  type InvoiceSearchQuery,
  type DeclareInvoicePaymentPayload,
  recordInvoiceDownloadsPayloadSchema,
  type RecordInvoiceDownloadsPayload,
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

import { AdminSurface } from "../../../platform/auth/admin-surface.decorator.js";
import { StaffUserId } from "../../../platform/auth/staff.decorator.js";
import { IntentKey } from "../../../platform/shared/http/intent-key.decorator.js";
import { AgentRead } from "../../../platform/agent-reads/agent-read.decorator.js";
import { ZodBody, ZodQuery } from "../../../platform/shared/http/zod-body.pipe.js";
import type { InvoiceDocument } from "../../documents/application/invoice-document-support.js";
import { GetIssuedInvoiceDocumentQuery } from "../../documents/application/queries/get-issued-invoice-document.query.js";
import { invoicePdfResponse } from "../../documents/http/invoice-pdf-response.js";
import { DeclareInvoicePaymentCommand } from "../application/commands/declare-invoice-payment.command.js";
import type { InvoiceCriterion } from "../domain/ports/invoice-finder.js";
import { SearchInvoicesQuery } from "../application/queries/search-invoices.query.js";
import { RecordInvoiceDownloadCommand } from "../application/commands/record-invoice-download.command.js";

/**
 * Surface **staff** de la pièce émise que le bloc sert lui-même : son PDF
 * rangé, le règlement déclaré à la main, le journal des téléchargements.
 * Mêmes adresses et même ressource de permission que les écrans de la
 * comptabilité, qui servent la liste, le détail et le récapitulatif : Nest
 * route par chemin complet, et les chemins ne se recouvrent pas.
 */
@Controller("admin")
@AdminSurface("b2b_accounting")
export class AdminIssuedPiecesController {
  constructor(
    private readonly queries: QueryBus,
    private readonly commands: CommandBus,
  ) {}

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

  /** « Impayée », avec son motif, « payée » ou « retirée » : un geste de plus au registre, jamais un état réécrit. */
  @Post("accounting/invoices/:invoiceId/payment-declarations")
  @HttpCode(HttpStatus.NO_CONTENT)
  async declarePayment(
    @Param("invoiceId") invoiceId: string,
    @Body(new ZodBody(declareInvoicePaymentPayloadSchema)) payload: DeclareInvoicePaymentPayload,
    @StaffUserId() staffUserId: string,
    @IntentKey() intentKey: string,
  ): Promise<void> {
    await this.commands.execute<DeclareInvoicePaymentCommand, void>(
      new DeclareInvoicePaymentCommand(
        invoiceId,
        payload.state,
        staffUserId,
        intentKey,
        payload.reason ?? null,
      ),
    );
  }

  /** Au plus cinq pièces, la plus récente d'abord : la recherche de l'en-tête. */
  @Get("accounting/invoice-search")
  @AgentRead("Des factures et avoirs émis, cherchés par numéro ou par total TTC exact")
  search(
    @Query(new ZodQuery(invoiceSearchQuerySchema)) query: InvoiceSearchQuery,
  ): Promise<readonly InvoiceSearchHit[]> {
    return this.queries.execute<SearchInvoicesQuery, readonly InvoiceSearchHit[]>(
      new SearchInvoicesQuery(criterionOf(query)),
    );
  }

  /** Le PDF/A-3 Factur-X rangé : 404 nommé tant que le rendu n'est pas fait. */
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

/** Le schéma garantit l'un des deux, et un seul. */
function criterionOf({ q, totalCents }: InvoiceSearchQuery): InvoiceCriterion {
  return totalCents === undefined ? { numberPart: q ?? "" } : { totalTtcCents: totalCents };
}
