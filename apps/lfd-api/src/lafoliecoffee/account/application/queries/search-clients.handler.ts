import type { ClientSearchView } from "@lfd/backoffice-contracts";
import { companyDisplayName } from "@lfd/contracts";
import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { ClientFinder } from "../../domain/ports/client-finder.js";
import { ClientSearchTerm } from "../../domain/value-objects/client-search-term.js";
import { SearchClientsQuery } from "./search-clients.query.js";

/** L'en-tête propose, il ne liste pas : au-delà, il faut préciser. */
const CLIENT_SEARCH_LIMIT = 6;

/**
 * Les propositions « client » de la recherche de l'en-tête. Les commandes n'y
 * sont pas : leur liste sait déjà les chercher, sous son propre droit.
 */
@QueryHandler(SearchClientsQuery)
export class SearchClientsHandler implements IQueryHandler<SearchClientsQuery, ClientSearchView> {
  constructor(private readonly clients: ClientFinder) {}

  async execute(query: SearchClientsQuery): Promise<ClientSearchView> {
    const found = await this.clients.search(ClientSearchTerm.of(query.text), CLIENT_SEARCH_LIMIT);
    return {
      companies: found.companies.map((company) => ({
        companyId: company.companyId,
        name: companyDisplayName(company),
        reference: company.reference,
      })),
      contacts: found.contacts.map((contact) => ({
        companyId: contact.companyId,
        companyName: companyDisplayName(contact),
        name: `${contact.firstName} ${contact.lastName}`.trim(),
        email: contact.email,
      })),
    };
  }
}
