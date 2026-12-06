import type { SiteRolesPayload } from "@lfd/backoffice-contracts";

/** Commande **staff** : enregistrer en bloc les rôles d'un site. */
export class SetSiteRolesCommand {
  constructor(
    readonly siteId: string,
    readonly payload: SiteRolesPayload,
  ) {}
}
