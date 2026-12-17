import { RESUPPLY_USED_NAMES_MAX, type ResupplyUsedNamesView } from "@lfd/backoffice-contracts";
import { type IQueryHandler, QueryHandler } from "@nestjs/cqrs";

import { ResupplyUsedNames } from "../domain/resupply-used-names.js";
import { ListResupplyUsedNamesQuery } from "./list-resupply-used-names.query.js";
import { ResupplySiteLabels } from "../domain/resupply-site-labels.js";
import { requireKnownSite } from "./known-site-support.js";

/** Sert les noms à proposer sur la carte « Envoyer un réassort » du fournil (R1g). */
@QueryHandler(ListResupplyUsedNamesQuery)
export class ListResupplyUsedNamesHandler implements IQueryHandler<
  ListResupplyUsedNamesQuery,
  ResupplyUsedNamesView
> {
  constructor(
    private readonly names: ResupplyUsedNames,
    private readonly sites: ResupplySiteLabels,
  ) {}

  async execute(query: ListResupplyUsedNamesQuery): Promise<ResupplyUsedNamesView> {
    const names = await this.names.usedAt(query.siteId, RESUPPLY_USED_NAMES_MAX);
    if (names.length === 0) {
      await requireKnownSite(this.sites, query.siteId);
    }
    return { names };
  }
}
