import type { AccountingActivitiesView } from "@lfd/backoffice-contracts";
import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { AccountingActivitiesReader } from "../../domain/ports/accounting-activity.repository.js";
import { ListAccountingActivitiesQuery } from "./list-accounting-activities.query.js";

/**
 * **Les activités** (Finance, `plan-facture-libre.md`, § 2.8) : chacune et
 * ses comptes de produit par taux, toutes versions datées — l'export prend
 * celle en vigueur au jour d'émission d'une pièce.
 */
@QueryHandler(ListAccountingActivitiesQuery)
export class ListAccountingActivitiesHandler implements IQueryHandler<
  ListAccountingActivitiesQuery,
  AccountingActivitiesView
> {
  constructor(private readonly activities: AccountingActivitiesReader) {}

  async execute(): Promise<AccountingActivitiesView> {
    const activities = await this.activities.all();
    return {
      activities: activities.map((activity) => ({
        id: activity.id,
        name: activity.name,
        accounts: activity.accounts.map((version) => ({ ...version })),
      })),
    };
  }
}
