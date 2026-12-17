import { type IQueryHandler, QueryHandler } from "@nestjs/cqrs";

import { MonthlyLedgerExportRetiredError } from "../../domain/errors/ledger-export-errors.js";
import { ExportMonthlyLedgerQuery } from "./ledger-export-queries.js";

/**
 * L'export par mois ne retient pas ce qu'il sort. Il refuse, pour qu'un écran
 * resté ouvert ne ressorte pas des pièces déjà parties.
 *
 * @throws {MonthlyLedgerExportRetiredError} toujours.
 */
@QueryHandler(ExportMonthlyLedgerQuery)
export class ExportMonthlyLedgerHandler implements IQueryHandler<ExportMonthlyLedgerQuery, never> {
  execute(): Promise<never> {
    return Promise.reject(new MonthlyLedgerExportRetiredError());
  }
}
