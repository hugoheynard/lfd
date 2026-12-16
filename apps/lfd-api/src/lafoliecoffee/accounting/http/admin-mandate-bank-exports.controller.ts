import {
  exportMandatesForBankPayloadSchema,
  rejectMandateAtBankPayloadSchema,
  type ExportMandatesForBankPayload,
  type MandateBankExportCreatedView,
  type MandateBankExportsView,
  type RejectMandateAtBankPayload,
} from "@lfd/backoffice-contracts";
import { contentDispositionAttachment, sanitiseFileName } from "@lfd/storage";
import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Res,
} from "@nestjs/common";
import { CommandBus, QueryBus } from "@nestjs/cqrs";
import type { Response } from "express";

import { AdminSurface, RequirePermission } from "../../../platform/auth/admin-surface.decorator.js";
import { StaffUserId } from "../../../platform/auth/staff.decorator.js";
import { ZodBody } from "../../../platform/shared/http/zod-body.pipe.js";
import { AbandonMandateBankExportCommand } from "../application/commands/abandon-mandate-bank-export.command.js";
import { ExportMandatesForBankCommand } from "../application/commands/export-mandates-for-bank.command.js";
import { MarkMandateBankExportImportedCommand } from "../application/commands/mark-mandate-bank-export-imported.command.js";
import { RejectMandateAtBankCommand } from "../application/commands/reject-mandate-at-bank.command.js";
import { ReportMandateKnownToBankCommand } from "../application/commands/report-mandate-known-to-bank.command.js";
import { RecordMandateBankExportDownloadCommand } from "../application/commands/record-mandate-bank-export-download.command.js";
import type { MandateBankFile } from "../application/queries/export-mandate-bank-file.handler.js";
import {
  ExportMandateBankFileQuery,
  GetMandateBankExportsQuery,
} from "../application/queries/mandate-bank-export-queries.js";
import { Idempotent } from "../../../platform/shared/http/idempotent.decorator.js";
import { IntentKey } from "../../../platform/shared/http/intent-key.decorator.js";
import { AgentRead } from "../../../platform/agent-reads/agent-read.decorator.js";

/**
 * **Les mandats à la banque** — l'export du fichier d'import des mandats du
 * portail de la banque, depuis la fiche de l'entité émettrice (plan
 * `documentation/comptabilite/mandat/export-des-mandats-pour-la-banque.md`).
 *
 * 🔴 Le fichier porte les IBAN en clair : il se lit sous l'ÉCRITURE comptable,
 * bien que ce soit un `GET` — le verbe ment sur ce qu'il fait sortir. Il n'est
 * ni rangé ni mis en cache (`no-store`), et part en pièce jointe.
 */
@Controller("admin/accounting/legal-entities")
@AdminSurface("b2b_accounting")
export class AdminMandateBankExportsController {
  constructor(
    private readonly commands: CommandBus,
    private readonly queries: QueryBus,
  ) {}

  /** À exporter, déjà importés, écartés nommés, exports passés. Sans IBAN. */
  @Get(":id/mandate-exports")
  @AgentRead("Les mandats de prélèvement à exporter vers la banque, déjà importés ou écartés")
  list(@Param("id") id: string): Promise<MandateBankExportsView> {
    return this.queries.execute<GetMandateBankExportsQuery, MandateBankExportsView>(
      new GetMandateBankExportsQuery(id),
    );
  }

  /**
   * Fige un export des mandats « à exporter » ; 409 s'il n'y en a pas. Le
   * corps est `{}`, validé strict : l'ancien `all` (renvoi complet, retiré le
   * 2026-10-23) est refusé (400) plutôt qu'ignoré, pour qu'un client périmé
   * n'obtienne pas en silence autre chose que ce qu'il a demandé. Une fois
   * par intention (`Idempotency-Key`) : la même clé rend le même export.
   */
  @Post(":id/mandate-exports")
  async export(
    @StaffUserId() staffUserId: string,
    @Param("id") id: string,
    @Body(new ZodBody(exportMandatesForBankPayloadSchema)) _payload: ExportMandatesForBankPayload,
    @IntentKey() intentKey: string,
  ): Promise<MandateBankExportCreatedView> {
    const exportId = await this.commands.execute<ExportMandatesForBankCommand, string>(
      new ExportMandatesForBankCommand(id, staffUserId, intentKey),
    );
    return { exportId };
  }

  /**
   * Le fichier, recalculé ; 409 si un compte ne correspond plus ou si l'export
   * est abandonné. Calculé D'ABORD, journalisé ENSUITE (R8) : un refus n'est
   * pas un téléchargement, et un fichier qu'on n'a pas pu journaliser ne part pas.
   */
  @Post(":id/mandate-exports/:exportId/file.csv")
  @HttpCode(HttpStatus.OK)
  @Idempotent("rend le même fichier ; chaque envoi reçu est un téléchargement, et sa trace le dit")
  @RequirePermission("b2b_accounting:write")
  @Header("Content-Type", "text/csv; charset=us-ascii")
  @Header("Cache-Control", "no-store")
  async file(
    @StaffUserId() staffUserId: string,
    @Param("id") id: string,
    @Param("exportId") exportId: string,
    @Res({ passthrough: true }) response: Response,
  ): Promise<string> {
    const file = await this.queries.execute<ExportMandateBankFileQuery, MandateBankFile>(
      new ExportMandateBankFileQuery(id, exportId),
    );
    await this.commands.execute<RecordMandateBankExportDownloadCommand, void>(
      new RecordMandateBankExportDownloadCommand(id, exportId, staffUserId),
    );
    response.setHeader(
      "Content-Disposition",
      contentDispositionAttachment(sanitiseFileName(file.fileName, "mandats-banque.csv")),
    );
    return file.csv;
  }

  /** L'ancienne adresse du même geste, pour les pages ouvertes avant le `POST` ; à retirer au déploiement suivant. */
  @Get(":id/mandate-exports/:exportId/file.csv")
  @RequirePermission("b2b_accounting:write")
  @Header("Content-Type", "text/csv; charset=us-ascii")
  @Header("Cache-Control", "no-store")
  fileByGet(
    @StaffUserId() staffUserId: string,
    @Param("id") id: string,
    @Param("exportId") exportId: string,
    @Res({ passthrough: true }) response: Response,
  ): Promise<string> {
    return this.file(staffUserId, id, exportId, response);
  }

  /** La banque l'a importé ; 409 si c'est déjà dit. */
  @Post(":id/mandate-exports/:exportId/imported")
  @HttpCode(HttpStatus.NO_CONTENT)
  @Idempotent(
    "transition : rejouée, l'export est clos et l'agrégat refuse (409) avant toute écriture ni fait",
  )
  async imported(
    @StaffUserId() staffUserId: string,
    @Param("id") id: string,
    @Param("exportId") exportId: string,
  ): Promise<void> {
    await this.commands.execute<MarkMandateBankExportImportedCommand, void>(
      new MarkMandateBankExportImportedCommand(id, exportId, staffUserId),
    );
  }

  /** Compte rendu CENET : la banque avait déjà ce mandat ; 409 avant le dépôt ou déjà corrigé. */
  @Post(":id/mandate-exports/:exportId/mandates/:mandateId/reported-known")
  @HttpCode(HttpStatus.NO_CONTENT)
  @Idempotent(
    "transition : rejouée, la ligne est déjà corrigée et l'agrégat refuse (409) avant toute écriture ni fait",
  )
  async reportedKnown(
    @StaffUserId() staffUserId: string,
    @Param("id") id: string,
    @Param("exportId") exportId: string,
    @Param("mandateId") mandateId: string,
  ): Promise<void> {
    await this.commands.execute<ReportMandateKnownToBankCommand, void>(
      new ReportMandateKnownToBankCommand(id, exportId, mandateId, staffUserId),
    );
  }

  /** Compte rendu CENET : ce mandat est en erreur, il redevient à exporter ; 409 avant le dépôt. */
  @Post(":id/mandate-exports/:exportId/mandates/:mandateId/rejected")
  @HttpCode(HttpStatus.NO_CONTENT)
  @Idempotent(
    "transition : rejouée, la ligne est déjà corrigée et l'agrégat refuse (409) avant toute écriture ni fait",
  )
  async rejected(
    @StaffUserId() staffUserId: string,
    @Param("id") id: string,
    @Param("exportId") exportId: string,
    @Param("mandateId") mandateId: string,
    @Body(new ZodBody(rejectMandateAtBankPayloadSchema)) payload: RejectMandateAtBankPayload,
  ): Promise<void> {
    await this.commands.execute<RejectMandateAtBankCommand, void>(
      new RejectMandateAtBankCommand(id, exportId, mandateId, payload.reason, staffUserId),
    );
  }

  /** La banque l'a rejeté : il cesse d'être en attente ; 409 s'il est déjà clos. */
  @Post(":id/mandate-exports/:exportId/abandoned")
  @HttpCode(HttpStatus.NO_CONTENT)
  @Idempotent(
    "transition : rejouée, l'export est clos et l'agrégat refuse (409) avant toute écriture ni fait",
  )
  async abandoned(
    @StaffUserId() staffUserId: string,
    @Param("id") id: string,
    @Param("exportId") exportId: string,
  ): Promise<void> {
    await this.commands.execute<AbandonMandateBankExportCommand, void>(
      new AbandonMandateBankExportCommand(id, exportId, staffUserId),
    );
  }
}
