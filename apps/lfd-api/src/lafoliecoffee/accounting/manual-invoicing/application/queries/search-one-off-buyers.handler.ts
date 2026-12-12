import type { OneOffBuyersView } from "@lfd/backoffice-contracts";
import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { OneOffBuyerSearch } from "../../domain/ports/one-off-buyer.repository.js";
import { SearchOneOffBuyersQuery } from "./search-one-off-buyers.query.js";

/** Ce qu'une recherche rend au plus : de quoi choisir, pas un annuaire. */
const SEARCH_LIMIT = 20;

/**
 * **Les acheteurs ponctuels déjà saisis** (`plan-facture-libre.md`, § 2.3),
 * par un morceau de leur nom, les plus récents d'abord : l'écran en reprend
 * l'identité pour pré-remplir une saisie, sans retaper l'adresse.
 */
@QueryHandler(SearchOneOffBuyersQuery)
export class SearchOneOffBuyersHandler implements IQueryHandler<
  SearchOneOffBuyersQuery,
  OneOffBuyersView
> {
  constructor(private readonly search: OneOffBuyerSearch) {}

  async execute(query: SearchOneOffBuyersQuery): Promise<OneOffBuyersView> {
    const buyers = await this.search.byName({
      text: query.text,
      ...(query.legalEntityId === undefined ? {} : { legalEntityId: query.legalEntityId }),
      limit: SEARCH_LIMIT,
    });
    return {
      buyers: buyers.map((buyer) => ({
        id: buyer.id,
        kind: buyer.kind,
        name: buyer.name,
        legalForm: buyer.legalForm,
        siren: buyer.siren,
        vatNumber: buyer.vatNumber,
        addressLines: buyer.addressLines,
        countryCode: buyer.countryCode,
        email: buyer.email,
        legalEntityId: buyer.legalEntityId,
        ledgerChoice: buyer.ledgerChoice,
        createdAt: buyer.createdAt.toISOString(),
      })),
    };
  }
}
