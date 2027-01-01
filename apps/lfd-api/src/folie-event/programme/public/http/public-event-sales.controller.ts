import type { FolieEventTeaserSaleView } from "@lfd/folie-event-contracts";
import { Controller, Get, Header } from "@nestjs/common";
import { QueryBus } from "@nestjs/cqrs";

import { Public } from "../../../../platform/auth/public.decorator.js";
import { ListPublicSalesQuery } from "../application/list-public-sales.js";

/**
 * **Les prix de l'accueil**, toutes soirées d'un coup, lus par le navigateur une
 * fois la page affichée. Adresse : `/folie-event/public/event-sales`. À part des
 * pages, qui se gardent : un prix et une place changent à chaque prise.
 */
@Controller("public/event-sales")
@Public()
export class PublicEventSalesController {
  constructor(private readonly queries: QueryBus) {}

  @Get()
  @Header("Cache-Control", "no-store")
  list(): Promise<readonly FolieEventTeaserSaleView[]> {
    return this.queries.execute<ListPublicSalesQuery, readonly FolieEventTeaserSaleView[]>(
      new ListPublicSalesQuery(),
    );
  }
}
