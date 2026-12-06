import type { JournalFactType } from "@lfd/backoffice-contracts/journal-facts";

import { ACCOUNT_FACTS } from "./account-facts.js";
import type { NamedRef } from "./journal-names.js";
import { CompanyStaffAct } from "./staff-acts.event.js";

/** La dérogation d'un site qui change, sous son nom du moment ; `null` : retirée. */
export interface SiteOverrideFact {
  readonly site: NamedRef;
  readonly enabled: boolean | null;
}

/**
 * L'équipe a réglé « Ce client donne une référence de commande » : la valeur
 * propre de la société (`null` : un site revenu à son principal), « concerne aussi ses sites », et les dérogations qui
 * changent. L'auteur est sur la ligne du journal, pas dans la charge.
 */
export class ExternalOrderNumberSetEvent extends CompanyStaffAct {
  constructor(
    company: NamedRef,
    readonly own: boolean | null,
    readonly sitesInherit: boolean,
    readonly siteOverrides: readonly SiteOverrideFact[],
  ) {
    super(company);
  }
  protected type(): JournalFactType {
    return ACCOUNT_FACTS.externalOrderNumberSet;
  }
  protected override details(): Record<string, unknown> {
    return {
      own: this.own,
      sitesInherit: this.sitesInherit,
      siteOverrides: this.siteOverrides.map(({ site, enabled }) => ({
        company: { id: site.id, name: site.name },
        enabled,
      })),
    };
  }
}
