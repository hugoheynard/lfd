import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { BusinessError } from "../../../../platform/shared/errors/app-error.js";
import { ProgrammeDesk } from "../../shared/application/programme-desk.js";
import type { Event } from "../domain/entities/event.js";
import { EventNotFoundError, EventsNotPublishedError } from "../domain/errors/event-errors.js";
import { EVENT_FACTS } from "../domain/event-facts.js";
import { EventRepository } from "../domain/ports/event.repository.js";
import { eventFact } from "./event-support.js";
import { PublicationChecks } from "./publication-checks.js";

export interface PublicationTarget {
  readonly id: string;
  /** La version que l'écran montrait : on ne publie pas ce qu'on n'a pas lu. */
  readonly version: number;
}

export class PublishEventsCommand {
  constructor(
    readonly targets: readonly PublicationTarget[],
    readonly staffUserId: string,
  ) {}
}

/** Publie un événement ou plusieurs, **tout ou rien** ; un refus nomme chaque événement qui bloque. */
@CommandHandler(PublishEventsCommand)
export class PublishEventsHandler implements ICommandHandler<PublishEventsCommand, void> {
  constructor(
    private readonly desk: ProgrammeDesk,
    private readonly events: EventRepository,
    private readonly checks: PublicationChecks,
  ) {}

  async execute({ targets, staffUserId }: PublishEventsCommand): Promise<void> {
    const scope = await this.desk.scopeOf(staffUserId);
    const seen = new Map(targets.map(({ id, version }) => [id, version]));
    await this.desk.writeAll(async () => {
      const events = await this.events.loadAll([...seen.keys()], scope);
      if (events.length < seen.size) {
        throw new EventNotFoundError();
      }
      const conditionsOf = await this.checks.for(events, scope);
      const published = publishedAmong(events, (event) =>
        event.publish(conditionsOf(event), seen.get(event.id) ?? 0),
      );
      if (published.length > 0) {
        await this.events.saveStandings(published, scope);
      }
      return published.map((event) => eventFact(event, EVENT_FACTS.published));
    });
  }
}

/** Ceux que `publish` a fait changer d'état. Seul, un refus garde ses mots ; à plusieurs, ils se lisent ensemble. */
function publishedAmong(
  events: readonly Event[],
  publish: (event: Event) => boolean,
): readonly Event[] {
  const refusals: string[] = [];
  const published = events.filter((event) => {
    try {
      return publish(event);
    } catch (error: unknown) {
      if (events.length === 1 || !(error instanceof BusinessError)) {
        throw error;
      }
      refusals.push(`${event.label} : ${error.message}`);
      return false;
    }
  });
  if (refusals.length > 0) {
    throw new EventsNotPublishedError(refusals);
  }
  return published;
}
