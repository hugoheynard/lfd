import {
  generateLedgerExportPayloadSchema,
  type GenerateLedgerExportPayload,
  type LedgerExportCreatedView,
  type LedgerExportsView,
} from "@lfd/backoffice-contracts";
import { contentDispositionAttachment, sanitiseFileName } from "@lfd/storage";
import { Body, Controller, Get, Param, Post, Res } from "@nestjs/common";
import { CommandBus, QueryBus } from "@nestjs/cqrs";
import type { Response } from "express";

import { AgentRead } from "../../../platform/agent-reads/agent-read.decorator.js";
import { AdminSurface } from "../../../platform/auth/admin-surface.decorator.js";
import { StaffUserId } from "../../../platform/auth/staff.decorator.js";
import { IntentKey } from "../../../platform/shared/http/intent-key.decorator.js";
import { ZodBody } from "../../../platform/shared/http/zod-body.pipe.js";
import { GenerateLedgerExportCommand } from "../application/commands/generate-ledger-export.command.js";
import type { LedgerFile } from "../application/queries/get-ledger-export-file.handler.js";
import {
  ExportMonthlyLedgerQuery,
  GetLedgerExportFileQuery,
  ListLedgerExportsQuery,
} from "../application/queries/ledger-export-queries.js";

/**
 * Surface **staff** de l'export comptable (journal VE3), sous
 * `company_finance` : un fichier par geste et par société, gardé, que le
 * cabinet importe tel quel. Une pièce ne part qu'une fois.
 */
@Controller("admin/accounting")
// Lu par l'espace Finance seul : le droit est `company_finance`.
@AdminSurface("company_finance")
export class AdminLedgerExportController {
  constructor(
    private readonly queries: QueryBus,
    private readonly commands: CommandBus,
  ) {}

  /** Ce qui reste à exporter, par société, et les fichiers déjà générés. */
  @Get("ledger-exports")
  @AgentRead("Les exports comptables générés, et les pièces qui restent à exporter")
  list(): Promise<LedgerExportsView> {
    return this.queries.execute<ListLedgerExportsQuery, LedgerExportsView>(
      new ListLedgerExportsQuery(),
    );
  }

  /** Génère le fichier des pièces jamais exportées ; `409` nommé s'il n'y en a pas. */
  @Post("ledger-exports")
  async generate(
    @Body(new ZodBody(generateLedgerExportPayloadSchema)) payload: GenerateLedgerExportPayload,
    @StaffUserId() staffUserId: string,
    @IntentKey() intentKey: string,
  ): Promise<LedgerExportCreatedView> {
    const id = await this.commands.execute<GenerateLedgerExportCommand, string>(
      new GenerateLedgerExportCommand(
        payload.legalEntityId,
        payload.upTo ?? null,
        staffUserId,
        intentKey,
      ),
    );
    return { id };
  }

  /** Le fichier gardé, à l'identique à chaque téléchargement. */
  @Get("ledger-exports/:exportId/file")
  async file(
    @Param("exportId") exportId: string,
    @Res({ passthrough: true }) response: Response,
  ): Promise<string> {
    const file = await this.queries.execute<GetLedgerExportFileQuery, LedgerFile>(
      new GetLedgerExportFileQuery(exportId),
    );
    // Posés au fichier rendu seulement : un refus reste du JSON lisible.
    response.setHeader("Content-Type", "text/csv; charset=utf-8");
    response.setHeader(
      "Content-Disposition",
      contentDispositionAttachment(sanitiseFileName(file.fileName, "VE3.csv")),
    );
    return file.csv;
  }

  /** L'export par mois, retiré : `409` qui dit de recharger l'écran. */
  @Get("ledger-export")
  @AgentRead("L'ancien export comptable par mois, retiré : il refuse toujours")
  retired(): Promise<never> {
    return this.queries.execute<ExportMonthlyLedgerQuery, never>(new ExportMonthlyLedgerQuery());
  }
}
