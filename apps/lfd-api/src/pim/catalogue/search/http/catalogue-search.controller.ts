import { Controller, Get, Query } from "@nestjs/common";
import { QueryBus } from "@nestjs/cqrs";
import {
  catalogueSearchQuerySchema,
  type CatalogueSearchQuery,
  type CatalogueSearchView,
} from "@lfd/pim-contracts";

import { AgentRead } from "../../../../platform/agent-reads/agent-read.decorator.js";
import { AdminSurface } from "../../../../platform/auth/admin-surface.decorator.js";
import { ZodQuery } from "../../../../platform/shared/http/zod-body.pipe.js";
import { SearchCatalogueQuery } from "../search-catalogue.js";

/** Les propositions « produit » et « catégorie » de la recherche de l'en-tête. */
@AdminSurface("pim_catalog")
@Controller("catalogue/search")
export class CatalogueSearchController {
  constructor(private readonly queries: QueryBus) {}

  @Get()
  @AgentRead("Des fiches produit et des familles, cherchées par nom ou référence")
  search(
    @Query(new ZodQuery(catalogueSearchQuerySchema)) query: CatalogueSearchQuery,
  ): Promise<CatalogueSearchView> {
    return this.queries.execute<SearchCatalogueQuery, CatalogueSearchView>(
      new SearchCatalogueQuery(query.q),
    );
  }
}
