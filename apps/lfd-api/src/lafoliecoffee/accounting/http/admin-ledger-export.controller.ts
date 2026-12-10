import { invoiceRecapQuerySchema } from "@lfd/backoffice-contracts";
import { Controller, Get, Query, Res } from "@nestjs/common";
import { QueryBus } from "@nestjs/cqrs";
import { contentDispositionAttachment, sanitiseFileName } from "@lfd/storage";
import type { Response } from "express";
import { z } from "zod";

import { AdminSurface } from "../../../platform/auth/admin-surface.decorator.js";
import { ZodQuery } from "../../../platform/shared/http/zod-body.pipe.js";
import type { LedgerFile } from "../application/queries/export-ledger.handler.js";
import { ExportLedgerQuery } from "../application/queries/ledger-export-queries.js";

/** `AAAA` dans `AAAA-MM`. */
const YEAR_LENGTH = 4;

/**
 * `?entity=<id>&month=AAAA-MM` — la forme seulement ; l'existence de la
 * société se juge dans la query (404 nommé). Le mois reprend la forme de
 * celui du récapitulatif des pièces émises.
 */
const ledgerExportQuerySchema = invoiceRecapQuerySchema
  .extend({ entity: z.string().min(1) })
  .transform(({ entity, month }) => ({
    entity,
    year: Number(month.slice(0, YEAR_LENGTH)),
    month: Number(month.slice(YEAR_LENGTH + 1)),
  }));
type LedgerExportQuery = z.output<typeof ledgerExportQuerySchema>;

/**
 * Surface **staff** de l'export comptable du mois (journal VE3), sous
 * `b2b_accounting:read`, comme l'écran des pièces émises : un fichier par
 * société et par mois, que le cabinet importe tel quel.
 */
@Controller("admin/accounting")
// Lu par l'espace Finance seul : `company_finance` y est accepté à côté de
// `b2b_accounting` (plan-espace-lfd-et-espace-lfc.md, § 2.10).
@AdminSurface("company_finance", "b2b_accounting")
export class AdminLedgerExportController {
  constructor(private readonly queries: QueryBus) {}

  /**
   * `VE3-AAAA-MM.csv`. `404` si la société n'existe pas ; un mois sans pièce
   * rend l'en-tête seul ; `409` / `500` nommés si une pièce ne s'écrit pas
   * (taux sans compte, pièce déséquilibrée ou illisible) — le mois entier est
   * alors refusé.
   */
  @Get("ledger-export")
  async export(
    @Query(new ZodQuery(ledgerExportQuerySchema)) query: LedgerExportQuery,
    @Res({ passthrough: true }) response: Response,
  ): Promise<string> {
    const file = await this.queries.execute<ExportLedgerQuery, LedgerFile>(
      new ExportLedgerQuery(query.entity, query.year, query.month),
    );
    // Posés au fichier rendu seulement : un refus reste du JSON lisible.
    response.setHeader("Content-Type", "text/csv; charset=utf-8");
    response.setHeader(
      "Content-Disposition",
      contentDispositionAttachment(sanitiseFileName(file.fileName, "VE3.csv")),
    );
    return file.csv;
  }
}
