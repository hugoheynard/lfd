import type { NewAccountsReadinessView } from "@lfd/backoffice-contracts";
import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { Clock } from "../../../../platform/time/clock.js";
import { newAccountsReadinessOf } from "../../domain/new-accounts-readiness.js";
import { LiveMercurialeCompanies } from "../../domain/ports/live-mercuriale-companies.js";
import { SalesSheetReader } from "../../domain/ports/sales-sheet.reader.js";
import { NO_ACCESS_REQUEST, readSalesSheet } from "../../domain/sales-oversight.js";
import { parisDayOf } from "../../domain/sales-today.js";
import { SALES_OVERSIGHT_MAX_SHEETS } from "./get-sales-oversight.handler.js";
import { GetNewAccountsReadinessQuery } from "./get-new-accounts-readiness.query.js";

/**
 * Lit les fiches comme le Suivi commercial (mêmes faits, mêmes étapes), garde
 * celles entrées aujourd'hui, et y ajoute la mercuriale lue aux prix.
 */
@QueryHandler(GetNewAccountsReadinessQuery)
export class GetNewAccountsReadinessHandler implements IQueryHandler<
  GetNewAccountsReadinessQuery,
  NewAccountsReadinessView
> {
  constructor(
    private readonly sheets: SalesSheetReader,
    private readonly mercuriales: LiveMercurialeCompanies,
    private readonly clock: Clock,
  ) {}

  async execute(): Promise<NewAccountsReadinessView> {
    const now = this.clock.now();
    const day = parisDayOf(now);
    const [facts, withMercuriale] = await Promise.all([
      this.sheets.read({}, SALES_OVERSIGHT_MAX_SHEETS),
      this.mercuriales.at(now),
    ]);
    const sheets = facts.map((fact) => readSalesSheet(fact, NO_ACCESS_REQUEST, now));
    return { date: day.day, accounts: newAccountsReadinessOf(sheets, day, withMercuriale) };
  }
}
