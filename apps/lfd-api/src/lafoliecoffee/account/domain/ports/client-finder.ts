import type { ClientSearchTerm } from "../value-objects/client-search-term.js";

export interface FoundCompany {
  readonly companyId: string;
  readonly raisonSociale: string;
  readonly enseigne: string;
  readonly reference: string;
}

export interface FoundContact {
  readonly companyId: string;
  readonly raisonSociale: string;
  readonly enseigne: string;
  readonly firstName: string;
  readonly lastName: string;
  readonly email: string;
}

export interface FoundClients {
  readonly companies: readonly FoundCompany[];
  readonly contacts: readonly FoundContact[];
}

/**
 * Port de **lecture** : les sociétés non supprimées qui répondent à une saisie,
 * et leurs interlocuteurs — contact principal, contacts notés, membres. Une
 * personne inscrite à plusieurs titres dans une société n'y sort qu'une fois.
 */
export abstract class ClientFinder {
  /** Au plus `limit` sociétés ET `limit` personnes. */
  abstract search(term: ClientSearchTerm, limit: number): Promise<FoundClients>;
}
