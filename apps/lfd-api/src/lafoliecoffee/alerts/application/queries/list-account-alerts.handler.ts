import type { AccountAlertView } from "@lfd/backoffice-contracts";
import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { StaffAuthorDirectory } from "../../../../staff/directory/domain/staff-author-directory.js";
import { AccountAlertRepository } from "../../domain/ports/account-alert.repository.js";
import { ListAccountAlertsQuery } from "./list-account-alerts.query.js";
import { CompanyNotFoundForAlertsError } from "../../domain/errors/alert-errors.js";
import { AlertCompanyReader } from "../../domain/ports/company.reader.js";

/**
 * Sert le journal d'un compte, du plus récent au plus ancien — avec le NOM de
 * qui a acquitté chaque alerte (`architecture-journalisation.md` §12, D3).
 * Lecture pure.
 */
@QueryHandler(ListAccountAlertsQuery)
export class ListAccountAlertsHandler implements IQueryHandler<
  ListAccountAlertsQuery,
  AccountAlertView[]
> {
  constructor(
    private readonly journal: AccountAlertRepository,
    private readonly staffAuthors: StaffAuthorDirectory,
    private readonly companies: AlertCompanyReader,
  ) {}

  async execute(query: ListAccountAlertsQuery): Promise<AccountAlertView[]> {
    const alerts = await this.journal.listForCompany(query.companyId);
    if (alerts.length === 0 && !(await this.companies.exists(query.companyId))) {
      throw new CompanyNotFoundForAlertsError(query.companyId);
    }
    const authors = await this.staffAuthors.identify(alerts.map((alert) => alert.acknowledgedBy));
    return alerts.map((alert) => ({
      ...alert,
      acknowledgedByName: authors.nameOf(alert.acknowledgedBy),
    }));
  }
}
