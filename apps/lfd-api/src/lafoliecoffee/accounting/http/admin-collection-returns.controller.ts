import { type CreatedIdResponse } from "@lfd/contracts";
import {
  confirmCollectionReturnImportFieldsSchema,
  recordCollectionReturnPayloadSchema,
  resolveCollectionReturnPayloadSchema,
  type BatchCollectionReturnsView,
  type CollectionReturnImportPreviewView,
  type CollectionReturnImportResultView,
  type CollectionReturnView,
  type RecordCollectionReturnPayload,
  type ResolveCollectionReturnPayload,
} from "@lfd/backoffice-contracts";
import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseIntPipe,
  Post,
  UploadedFile,
  UseInterceptors,
} from "@nestjs/common";
import { CommandBus, QueryBus } from "@nestjs/cqrs";
import { FileInterceptor } from "@nestjs/platform-express";

import { AdminSurface } from "../../../platform/auth/admin-surface.decorator.js";
import { StaffUserId } from "../../../platform/auth/staff.decorator.js";
import { ZodBody } from "../../../platform/shared/http/zod-body.pipe.js";
import { ConfirmCollectionReturnImportCommand } from "../application/commands/confirm-collection-return-import.command.js";
import { RecordCollectionReturnCommand } from "../application/commands/record-collection-return.command.js";
import { RepresentCollectionReturnCommand } from "../application/commands/represent-collection-return.command.js";
import { SettleCollectionReturnCommand } from "../application/commands/settle-collection-return.command.js";
import { WriteOffCollectionReturnCommand } from "../application/commands/write-off-collection-return.command.js";
import {
  GetBatchCollectionReturnsQuery,
  GetPayerCollectionReturnsQuery,
  PreviewCollectionReturnImportQuery,
} from "../application/queries/collection-return-queries.js";
import { bankFileText, jsonField, type BankFilePart } from "./bank-return-file-upload.js";
import { Idempotent } from "../../../platform/shared/http/idempotent.decorator.js";
import { AgentRead } from "../../../platform/agent-reads/agent-read.decorator.js";

/** Un relevé de retours pèse quelques dizaines de Ko ; au-delà, ce n'en est pas un. */
const BANK_FILE_HARD_LIMIT = 5 * 1024 * 1024;

/**
 * **Les retours bancaires** (plan
 * `documentation/comptabilite/prelevement/retours-bancaires.md`). L'action se déduit du verbe : `GET` lit (`b2b_accounting:read`), le
 * reste écrit (`b2b_accounting:write`, arbitrage A39) — y compris l'aperçu
 * d'un import, qui ne sert qu'à qui confirmera.
 */
@Controller("admin/accounting/collection-returns")
@AdminSurface("b2b_accounting")
export class AdminCollectionReturnsController {
  constructor(
    private readonly queries: QueryBus,
    private readonly commands: CommandBus,
  ) {}

  /** Les retours d'un lot, et les motifs pour en saisir un. */
  @Get("batches/:batchId")
  @AgentRead("Les rejets bancaires d'un lot de prélèvement, et les motifs possibles")
  ofBatch(@Param("batchId") batchId: string): Promise<BatchCollectionReturnsView> {
    return this.queries.execute<GetBatchCollectionReturnsQuery, BatchCollectionReturnsView>(
      new GetBatchCollectionReturnsQuery(batchId),
    );
  }

  /** Les retours d'un payeur — la fiche client. */
  @Get("payers/:companyId")
  @AgentRead("Les rejets bancaires des prélèvements d'un client")
  ofPayer(@Param("companyId") companyId: string): Promise<readonly CollectionReturnView[]> {
    return this.queries.execute<GetPayerCollectionReturnsQuery, readonly CollectionReturnView[]>(
      new GetPayerCollectionReturnsQuery(companyId),
    );
  }

  /** « Signaler un retour » sur une ligne déposée. */
  @Post("batches/:batchId/lines/:rank")
  @Idempotent(
    "sous le verrou du lot : rejouée, la ligne a déjà son retour et l'agrégat refuse (409 LineAlreadyReturnedError) avant toute écriture ni fait",
  )
  async record(
    @StaffUserId() staffUserId: string,
    @Param("batchId") batchId: string,
    @Param("rank", ParseIntPipe) rank: number,
    @Body(new ZodBody(recordCollectionReturnPayloadSchema)) payload: RecordCollectionReturnPayload,
  ): Promise<CreatedIdResponse> {
    const id = await this.commands.execute<RecordCollectionReturnCommand, string>(
      new RecordCollectionReturnCommand(
        batchId,
        rank,
        payload.kind,
        payload.reasonCode,
        payload.reasonLabel,
        payload.returnedOn,
        payload.feeCents,
        staffUserId,
      ),
    );
    return { id };
  }

  /** Re-présenter au prochain lot ; 409 en nommant pourquoi pas. */
  @Post(":id/represent")
  @HttpCode(HttpStatus.NO_CONTENT)
  @Idempotent(
    "transition : rejouée, le retour n'est plus en attente et l'agrégat refuse (409) avant toute écriture ni fait",
  )
  async represent(@StaffUserId() staffUserId: string, @Param("id") id: string): Promise<void> {
    await this.commands.execute<RepresentCollectionReturnCommand, void>(
      new RepresentCollectionReturnCommand(id, staffUserId),
    );
  }

  /** Réglé autrement — lien de paiement, virement. */
  @Post(":id/settle-otherwise")
  @HttpCode(HttpStatus.NO_CONTENT)
  @Idempotent(
    "transition : rejouée, le retour n'est plus en attente et l'agrégat refuse (409) avant toute écriture ni fait",
  )
  async settle(
    @StaffUserId() staffUserId: string,
    @Param("id") id: string,
    @Body(new ZodBody(resolveCollectionReturnPayloadSchema))
    payload: ResolveCollectionReturnPayload,
  ): Promise<void> {
    await this.commands.execute<SettleCollectionReturnCommand, void>(
      new SettleCollectionReturnCommand(id, payload.note, staffUserId),
    );
  }

  /** Passé en perte, avec un motif. */
  @Post(":id/write-off")
  @HttpCode(HttpStatus.NO_CONTENT)
  @Idempotent(
    "transition : rejouée, le retour n'est plus en attente et l'agrégat refuse (409) avant toute écriture ni fait",
  )
  async writeOff(
    @StaffUserId() staffUserId: string,
    @Param("id") id: string,
    @Body(new ZodBody(resolveCollectionReturnPayloadSchema))
    payload: ResolveCollectionReturnPayload,
  ): Promise<void> {
    await this.commands.execute<WriteOffCollectionReturnCommand, void>(
      new WriteOffCollectionReturnCommand(id, payload.note, staffUserId),
    );
  }

  /** L'aperçu d'un `pain.002` ou d'un `camt.054` : rien n'est écrit. */
  @Post("import/preview")
  @HttpCode(HttpStatus.OK)
  @UseInterceptors(FileInterceptor("file", { limits: { fileSize: BANK_FILE_HARD_LIMIT } }))
  @Idempotent("lecture en POST (le fichier en corps) : rapproche et rend l'aperçu, n'écrit rien")
  preview(
    @UploadedFile() file: BankFilePart | undefined,
  ): Promise<CollectionReturnImportPreviewView> {
    return this.queries.execute<
      PreviewCollectionReturnImportQuery,
      CollectionReturnImportPreviewView
    >(new PreviewCollectionReturnImportQuery(bankFileText(file)));
  }

  /** Enregistre les transactions retenues — le fichier de nouveau, relu. */
  @Post("import/confirm")
  @UseInterceptors(FileInterceptor("file", { limits: { fileSize: BANK_FILE_HARD_LIMIT } }))
  @Idempotent(
    "tout ou rien, par la référence de chaque transaction : rejoué, chaque retour retenu est déjà enregistré (ligne déjà retournée, essai déjà retourné) et l'import entier est refusé (409) avant toute écriture",
  )
  async confirm(
    @StaffUserId() staffUserId: string,
    @UploadedFile() file: BankFilePart | undefined,
    @Body("endToEndIds") rawIds: unknown,
  ): Promise<CollectionReturnImportResultView> {
    const fields = new ZodBody(confirmCollectionReturnImportFieldsSchema).transform({
      endToEndIds: jsonField(rawIds),
    });
    return this.commands.execute<
      ConfirmCollectionReturnImportCommand,
      CollectionReturnImportResultView
    >(
      new ConfirmCollectionReturnImportCommand(bankFileText(file), fields.endToEndIds, staffUserId),
    );
  }
}
