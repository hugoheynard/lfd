import {
  declineManualQuotePayloadSchema,
  invoiceManualQuotePayloadSchema,
  manualQuotePayloadSchema,
  manualQuotesQuerySchema,
  SIGNED_MANUAL_QUOTE_FIELD,
  type DeclineManualQuotePayload,
  type InvoiceManualQuotePayload,
  type ManualQuoteCreatedView,
  type ManualQuoteDetailView,
  type ManualQuotePayload,
  type ManualQuotesQuery,
  type ManualQuotesView,
} from "@lfd/backoffice-contracts";
import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Put,
  Query,
  Res,
  StreamableFile,
  UploadedFile,
  UseInterceptors,
} from "@nestjs/common";
import { CommandBus, QueryBus } from "@nestjs/cqrs";
import { FileInterceptor } from "@nestjs/platform-express";
import { contentDispositionAttachment, sanitiseFileName } from "@lfd/storage";
import type { Response } from "express";

import type { InvoiceDocument } from "../../../../invoicing/channels/documents/index.js";
import { AdminSurface } from "../../../../platform/auth/admin-surface.decorator.js";
import { StaffUserId } from "../../../../platform/auth/staff.decorator.js";
import { InvalidScannedDocumentError } from "../../../../platform/shared/errors/storage-errors.js";
import { IntentKey } from "../../../../platform/shared/http/intent-key.decorator.js";
import { ZodBody, ZodQuery } from "../../../../platform/shared/http/zod-body.pipe.js";
import { invoicePdfResponse } from "../../http/invoice-pdf-response.js";
import { AttachSignedManualQuoteCommand } from "../application/commands/attach-signed-manual-quote.command.js";
import { CreateManualQuoteCommand } from "../application/commands/create-manual-quote.command.js";
import { DeclineManualQuoteCommand } from "../application/commands/decline-manual-quote.command.js";
import { DuplicateManualQuoteCommand } from "../application/commands/duplicate-manual-quote.command.js";
import { InvoiceManualQuoteCommand } from "../application/commands/invoice-manual-quote.command.js";
import { ReviseManualQuoteCommand } from "../application/commands/revise-manual-quote.command.js";
import { SendManualQuoteNoticeCommand } from "../application/commands/send-manual-quote-notice.command.js";
import { SendManualQuoteCommand } from "../application/commands/send-manual-quote.command.js";
import { GetManualQuoteDocumentQuery } from "../application/queries/get-manual-quote-document.query.js";
import { GetManualQuoteQuery } from "../application/queries/get-manual-quote.query.js";
import type { SignedManualQuoteFile } from "../application/queries/get-signed-manual-quote.handler.js";
import { GetSignedManualQuoteQuery } from "../application/queries/get-signed-manual-quote.query.js";
import { ListManualQuotesQuery } from "../application/queries/list-manual-quotes.query.js";
import { AgentRead } from "../../../../platform/agent-reads/agent-read.decorator.js";

/** Backstop DoS du multipart, le double de la borne du domaine (10 Mo). */
const SIGNED_UPLOAD_HARD_LIMIT = 20 * 1024 * 1024;

/** Le peu qu'on lit du fichier Multer — le domaine valide le reste. */
interface UploadedSignedQuote {
  readonly originalname: string;
  readonly buffer: Buffer;
}

/**
 * Surface **staff** du devis libre (`plan-facture-libre.md`, § 2.7, § 2.12
 * decies), sous le droit des factures libres. Chaque geste par intention : un
 * double clic ne crée, n'envoie ni ne facture deux fois.
 */
@Controller("admin/accounting/manual-quotes")
@AdminSurface("manual_invoices")
export class AdminManualQuotesController {
  constructor(
    private readonly commands: CommandBus,
    private readonly queries: QueryBus,
  ) {}

  /** Les devis, les plus récents d'abord, par société et par état (« expiré » compris). */
  @Get()
  @AgentRead("Les devis libres, par société émettrice et par état")
  list(
    @Query(new ZodQuery(manualQuotesQuerySchema)) filters: ManualQuotesQuery,
  ): Promise<ManualQuotesView> {
    return this.queries.execute<ListManualQuotesQuery, ManualQuotesView>(
      new ListManualQuotesQuery(filters),
    );
  }

  /** Un devis, sa saisie, ses montants figés et l'état de son e-mail. */
  @Get(":quoteId")
  @AgentRead("Un devis libre : sa saisie, ses montants et l'état de son e-mail")
  detail(@Param("quoteId") quoteId: string): Promise<ManualQuoteDetailView> {
    return this.queries.execute<GetManualQuoteQuery, ManualQuoteDetailView>(
      new GetManualQuoteQuery(quoteId),
    );
  }

  /** Le PDF du devis — l'exemplaire envoyé s'il est rangé ; « BROUILLON » sur un brouillon. */
  @Get(":quoteId/pdf")
  async document(
    @Param("quoteId") quoteId: string,
    @Res({ passthrough: true }) response: Response,
  ): Promise<StreamableFile> {
    const document = await this.queries.execute<GetManualQuoteDocumentQuery, InvoiceDocument>(
      new GetManualQuoteDocumentQuery(quoteId),
    );
    return invoicePdfResponse(document, response);
  }

  /** Crée un brouillon et rend son identifiant. */
  @Post()
  @HttpCode(HttpStatus.CREATED)
  async create(
    @Body(new ZodBody(manualQuotePayloadSchema)) payload: ManualQuotePayload,
    @StaffUserId() staffUserId: string,
    @IntentKey() intentKey: string,
  ): Promise<ManualQuoteCreatedView> {
    const id = await this.commands.execute<CreateManualQuoteCommand, string>(
      new CreateManualQuoteCommand(payload, staffUserId, intentKey),
    );
    return { id };
  }

  /** Modifie un brouillon : la saisie entière, montants recalculés. */
  @Put(":quoteId")
  @HttpCode(HttpStatus.NO_CONTENT)
  async revise(
    @Param("quoteId") quoteId: string,
    @Body(new ZodBody(manualQuotePayloadSchema)) payload: ManualQuotePayload,
    @StaffUserId() staffUserId: string,
    @IntentKey() intentKey: string,
  ): Promise<void> {
    await this.commands.execute<ReviseManualQuoteCommand, void>(
      new ReviseManualQuoteCommand(quoteId, payload, staffUserId, intentKey),
    );
  }

  /** Envoie le devis ; son e-mail suit l'envoi automatique ou manuel de la société. */
  @Post(":quoteId/send")
  @HttpCode(HttpStatus.NO_CONTENT)
  async send(
    @Param("quoteId") quoteId: string,
    @StaffUserId() staffUserId: string,
    @IntentKey() intentKey: string,
  ): Promise<void> {
    await this.commands.execute<SendManualQuoteCommand, void>(
      new SendManualQuoteCommand(quoteId, staffUserId, intentKey),
    );
  }

  /** « Envoyer le devis » : l'e-mail d'un devis envoyé en envoi manuel. */
  @Post(":quoteId/notice")
  @HttpCode(HttpStatus.NO_CONTENT)
  async sendNotice(
    @Param("quoteId") quoteId: string,
    @StaffUserId() staffUserId: string,
    @IntentKey() intentKey: string,
  ): Promise<void> {
    await this.commands.execute<SendManualQuoteNoticeCommand, void>(
      new SendManualQuoteNoticeCommand(quoteId, staffUserId, intentKey),
    );
  }

  /** Le client a refusé : un état final, avec son motif. */
  @Post(":quoteId/decline")
  @HttpCode(HttpStatus.NO_CONTENT)
  async decline(
    @Param("quoteId") quoteId: string,
    @Body(new ZodBody(declineManualQuotePayloadSchema)) payload: DeclineManualQuotePayload,
    @StaffUserId() staffUserId: string,
    @IntentKey() intentKey: string,
  ): Promise<void> {
    await this.commands.execute<DeclineManualQuoteCommand, void>(
      new DeclineManualQuoteCommand(quoteId, payload.reason, staffUserId, intentKey),
    );
  }

  /** Joint l'exemplaire signé par le client, ou remplace le précédent. */
  @Put(":quoteId/signed")
  @HttpCode(HttpStatus.NO_CONTENT)
  @UseInterceptors(
    FileInterceptor(SIGNED_MANUAL_QUOTE_FIELD, { limits: { fileSize: SIGNED_UPLOAD_HARD_LIMIT } }),
  )
  async attachSigned(
    @Param("quoteId") quoteId: string,
    @UploadedFile() file: UploadedSignedQuote | undefined,
    @StaffUserId() staffUserId: string,
    @IntentKey() intentKey: string,
  ): Promise<void> {
    if (file === undefined) {
      throw new InvalidScannedDocumentError("aucun fichier reçu.");
    }
    await this.commands.execute<AttachSignedManualQuoteCommand, void>(
      new AttachSignedManualQuoteCommand(
        quoteId,
        file.originalname,
        file.buffer,
        staffUserId,
        intentKey,
      ),
    );
  }

  /** L'exemplaire signé, en **pièce jointe** : un contenu téléversé ne se rend pas `inline`. */
  @Get(":quoteId/signed")
  async signed(
    @Param("quoteId") quoteId: string,
    @Res({ passthrough: true }) response: Response,
  ): Promise<StreamableFile> {
    const file = await this.queries.execute<GetSignedManualQuoteQuery, SignedManualQuoteFile>(
      new GetSignedManualQuoteQuery(quoteId),
    );
    response.setHeader("Content-Type", file.contentType);
    response.setHeader("X-Content-Type-Options", "nosniff");
    response.setHeader(
      "Content-Disposition",
      contentDispositionAttachment(sanitiseFileName(file.fileName, "devis-signe")),
    );
    return new StreamableFile(file.bytes);
  }

  /** « Facturer ce devis » : la facture libre à ses montants, sous le choix comptable donné. */
  @Post(":quoteId/invoice")
  @HttpCode(HttpStatus.CREATED)
  async invoice(
    @Param("quoteId") quoteId: string,
    @Body(new ZodBody(invoiceManualQuotePayloadSchema)) payload: InvoiceManualQuotePayload,
    @StaffUserId() staffUserId: string,
    @IntentKey() intentKey: string,
  ): Promise<ManualQuoteCreatedView> {
    const id = await this.commands.execute<InvoiceManualQuoteCommand, string>(
      new InvoiceManualQuoteCommand(quoteId, payload?.activityId ?? null, staffUserId, intentKey),
    );
    return { id };
  }

  /** Duplique un devis en un brouillon neuf ; rend son identifiant. */
  @Post(":quoteId/duplicate")
  @HttpCode(HttpStatus.CREATED)
  async duplicate(
    @Param("quoteId") quoteId: string,
    @StaffUserId() staffUserId: string,
    @IntentKey() intentKey: string,
  ): Promise<ManualQuoteCreatedView> {
    const id = await this.commands.execute<DuplicateManualQuoteCommand, string>(
      new DuplicateManualQuoteCommand(quoteId, staffUserId, intentKey),
    );
    return { id };
  }
}
