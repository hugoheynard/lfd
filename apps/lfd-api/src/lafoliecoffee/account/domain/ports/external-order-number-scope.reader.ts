import type { ExternalOrderNumberScopeView } from "@lfd/contracts";

/**
 * Port de **lecture** du réglage « Ce client donne une référence de commande »
 * pour la carte de la fiche client : la société et, pour un principal,
 * chacun de ses sites.
 */
export abstract class ExternalOrderNumberScopeReader {
  /** `null` : société inconnue. */
  abstract read(companyId: string): Promise<ExternalOrderNumberScopeView | null>;
}
