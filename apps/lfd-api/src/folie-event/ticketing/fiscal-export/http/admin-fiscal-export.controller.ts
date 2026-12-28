import { contentDispositionAttachment, sanitiseFileName } from "@lfd/storage";
import { Controller, Get, Query, Res } from "@nestjs/common";
import { QueryBus } from "@nestjs/cqrs";
import type { Response } from "express";
import { z } from "zod";

import { AgentRead } from "../../../../platform/agent-reads/agent-read.decorator.js";
import { AdminSurface } from "../../../../platform/auth/admin-surface.decorator.js";
import { StaffUserId } from "../../../../platform/auth/staff.decorator.js";
import { dayFilter, idFilter } from "../../../../platform/shared/http/query-filters.js";
import { ZodQuery } from "../../../../platform/shared/http/zod-body.pipe.js";
import {
  ExportFiscalSalesQuery,
  type FiscalExportFile,
} from "../application/export-fiscal-sales.js";

const fiscalExportQuerySchema = z.strictObject({
  legalEntityId: idFilter,
  from: dayFilter,
  to: dayFilter,
});

type FiscalExportFilters = z.infer<typeof fiscalExportQuerySchema>;

/**
 * **L'export fiscal de la billetterie** (`plan-e5.md`, § 6.5 et § 7), sous
 * `/folie-event/admin/fiscal-export` et le droit à part `folie_event_fiscal` :
 * la liste porte des noms. Une société hors du mur répond 404.
 */
@Controller("admin")
@AdminSurface("folie_event_fiscal")
export class AdminFiscalExportController {
  constructor(private readonly queries: QueryBus) {}

  @Get("fiscal-export")
  @AgentRead(
    "L'export fiscal de Folie Events : une ligne par billet vendu, offert ou gratuit d'une société sur une période, séance d'origine et finale, prix, taux, état et remboursement",
  )
  async export(
    @Query(new ZodQuery(fiscalExportQuerySchema)) filters: FiscalExportFilters,
    @StaffUserId() staffUserId: string,
    @Res({ passthrough: true }) response: Response,
  ): Promise<string> {
    const file = await this.queries.execute<ExportFiscalSalesQuery, FiscalExportFile>(
      new ExportFiscalSalesQuery(filters.legalEntityId, filters.from, filters.to, staffUserId),
    );
    // Posés au fichier rendu seulement : un refus reste du JSON lisible.
    response.setHeader("Content-Type", "text/csv; charset=utf-8");
    response.setHeader(
      "Content-Disposition",
      contentDispositionAttachment(sanitiseFileName(file.fileName, "folie-event-ventes.csv")),
    );
    return file.csv;
  }
}
