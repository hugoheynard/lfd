import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { Clock } from "../../../../platform/time/clock.js";
import { PublishedEvents } from "../../channels/index.js";

export class ListPublicAddressesQuery {}

/**
 * Toutes les adresses qui mènent à une page visible, anciennes comprises. Le
 * site la garde une minute : une adresse qui n'y est pas répond 404 sans
 * coûter une lecture de la base.
 */
@QueryHandler(ListPublicAddressesQuery)
export class ListPublicAddressesHandler implements IQueryHandler<
  ListPublicAddressesQuery,
  readonly string[]
> {
  constructor(
    private readonly published: PublishedEvents,
    private readonly clock: Clock,
  ) {}

  execute(): Promise<readonly string[]> {
    return this.published.addresses(this.clock.now());
  }
}
