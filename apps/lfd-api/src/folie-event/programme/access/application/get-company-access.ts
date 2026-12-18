import type {
  FolieEventCompanyAccessView,
  FolieEventCompanyManagerView,
} from "@lfd/backoffice-contracts";
import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { EntitiesInService } from "../../../../legal-entities/channels/readings/entities-in-service.js";
import { EntityNames } from "../../../../legal-entities/channels/readings/entity-names.js";
import { StaffAuthorDirectory } from "../../../../staff/directory/domain/staff-author-directory.js";
import { StaffPermissionHolders } from "../../../../staff/directory/domain/staff-permission-holders.js";
import { CompanyAccessReader } from "../domain/ports/company-access.reader.js";
import { companiesNamed } from "./company-listing.js";

export class GetCompanyAccessQuery {}

/**
 * Qui gère quelle société : les personnes qui tiennent le droit « Programme »,
 * même sans société (c'est à elles qu'on en ouvre), et celles qui ont une
 * société sans tenir le droit (un accès sans effet, à voir pour le retirer).
 */
@QueryHandler(GetCompanyAccessQuery)
export class GetCompanyAccessHandler implements IQueryHandler<
  GetCompanyAccessQuery,
  FolieEventCompanyAccessView
> {
  constructor(
    private readonly accesses: CompanyAccessReader,
    private readonly holders: StaffPermissionHolders,
    private readonly directory: StaffAuthorDirectory,
    private readonly names: EntityNames,
    private readonly inService: EntitiesInService,
  ) {}

  async execute(): Promise<FolieEventCompanyAccessView> {
    const [managed, holders, inService] = await Promise.all([
      this.accesses.all(),
      this.holders.holdersOf("folie_event_programme:read"),
      this.inService.list(),
    ]);
    const companyIds = new Map(managed.map((row) => [row.staffUserId, row.companyIds]));
    const holding = new Set(holders.map((holder) => holder.staffUserId));
    const people = [...new Set([...holding, ...companyIds.keys()])];
    const authors = await this.directory.identify(people);
    const shown = new Set([
      ...inService.map((entity) => entity.id),
      ...managed.flatMap((row) => row.companyIds),
    ]);

    const managers: FolieEventCompanyManagerView[] = people.map((staffUserId) => ({
      staffUserId,
      name: authors.nameOf(staffUserId),
      holdsProgramme: holding.has(staffUserId),
      companyIds: companyIds.get(staffUserId) ?? [],
    }));
    return {
      companies: await companiesNamed([...shown], { names: this.names, inService: this.inService }),
      managers: managers.sort((a, b) =>
        (a.name ?? a.staffUserId).localeCompare(b.name ?? b.staffUserId, "fr"),
      ),
    };
  }
}
