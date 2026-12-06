import { instantToLocal, type UnroutedPlannedColumnView } from "@lfd/contracts";
import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { Clock } from "../../../../../platform/time/clock.js";
import { UnroutedMissedColumns } from "../../../../../recurring/channels/commerce/index.js";
import { CompanyDisplayNamesReader } from "../../domain/ports/company-display-names.reader.js";
import { ListUnroutedPlannedColumnsQuery } from "./list-unrouted-planned-columns.query.js";

/** Au plus autant de lignes : la liste se vide à mesure qu'on reprend. */
export const UNROUTED_LIST_LIMIT = 200;

/**
 * **« Commandes planifiées à reprendre »**
 * (`documentation/commandes/planificateur/plan-reprise-commande-sans-creneau.md`, § 3.1) :
 * la lecture que le planificateur publie, à partir d'aujourd'hui à Paris, et
 * le nom de chaque société, lu par le commerce en une lecture pour la liste.
 */
@QueryHandler(ListUnroutedPlannedColumnsQuery)
export class ListUnroutedPlannedColumnsHandler implements IQueryHandler<
  ListUnroutedPlannedColumnsQuery,
  readonly UnroutedPlannedColumnView[]
> {
  constructor(
    private readonly columns: UnroutedMissedColumns,
    private readonly companies: CompanyDisplayNamesReader,
    private readonly clock: Clock,
  ) {}

  async execute(): Promise<readonly UnroutedPlannedColumnView[]> {
    const today = instantToLocal(this.clock.now()).day;
    const columns = await this.columns.upcoming(today, UNROUTED_LIST_LIMIT);
    const names = await this.companies.namesOf([...new Set(columns.map((c) => c.companyId))]);
    return columns.map((column) => ({
      columnId: column.columnId,
      companyId: column.companyId,
      companyName: names.get(column.companyId) ?? null,
      buyerUserId: column.buyerUserId,
      serviceDay: column.serviceDay,
      lines: column.lines.map((line) => ({ sku: line.sku, quantity: line.quantity })),
    }));
  }
}
