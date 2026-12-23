import { Controller, Get } from "@nestjs/common";
import { QueryBus } from "@nestjs/cqrs";
import { SkipThrottle } from "@nestjs/throttler";

import { Public } from "../../../../platform/auth/public.decorator.js";
import { ListPublicAddressesQuery } from "../application/list-public-addresses.js";

/**
 * **Les adresses qui répondent** (`plan-front.md`, § 9 bis), pour que le site
 * refuse les autres sans lire la base. Publique comme les pages qu'elle nomme :
 * une page pas encore ouverte n'y est pas. Le Worker du site la lit pour tous,
 * sans IP : hors du compteur de Nest, comme la page.
 */
@Controller("public/event-addresses")
@Public()
export class PublicEventAddressesController {
  constructor(private readonly queries: QueryBus) {}

  @Get()
  @SkipThrottle()
  list(): Promise<readonly string[]> {
    return this.queries.execute<ListPublicAddressesQuery, readonly string[]>(
      new ListPublicAddressesQuery(),
    );
  }
}
