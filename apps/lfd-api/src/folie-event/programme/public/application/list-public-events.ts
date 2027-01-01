import type { FolieEventPublicEventSummaryView } from "@lfd/folie-event-contracts";
import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { Clock } from "../../../../platform/time/clock.js";
import { PublishedEvents } from "../../channels/index.js";
import { publicSummaryView } from "./public-views.js";

export class ListPublicEventsQuery {}

/** Les soirées publiées, page ouverte, qui ont une séance à venir ; la plus proche d'abord. */
@QueryHandler(ListPublicEventsQuery)
export class ListPublicEventsHandler implements IQueryHandler<
  ListPublicEventsQuery,
  readonly FolieEventPublicEventSummaryView[]
> {
  constructor(
    private readonly published: PublishedEvents,
    private readonly clock: Clock,
  ) {}

  async execute(): Promise<readonly FolieEventPublicEventSummaryView[]> {
    const at = this.clock.now();
    const events = await this.published.upcoming(at);
    return events.flatMap((event) => publicSummaryView(event, at) ?? []);
  }
}
