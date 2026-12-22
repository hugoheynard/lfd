import type { ThirdPartyAppsView } from "@lfd/backoffice-contracts";
import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { ThirdPartyAppListing } from "../../domain/ports/third-party-app-listing.js";
import { ListThirdPartyAppsQuery } from "./list-third-party-apps.query.js";

/**
 * **La liste des applications tierces** : l'écran de réglage, et le choix de
 * la saisie du comptoir (sans les archivées).
 */
@QueryHandler(ListThirdPartyAppsQuery)
export class ListThirdPartyAppsHandler implements IQueryHandler<
  ListThirdPartyAppsQuery,
  ThirdPartyAppsView
> {
  constructor(private readonly listing: ThirdPartyAppListing) {}

  async execute(query: ListThirdPartyAppsQuery): Promise<ThirdPartyAppsView> {
    const apps = await this.listing.listed(query.includeArchived);
    return {
      apps: apps.map((app) => ({
        id: app.id,
        name: app.name,
        archivedAt: app.archivedAt === null ? null : app.archivedAt.toISOString(),
      })),
    };
  }
}
