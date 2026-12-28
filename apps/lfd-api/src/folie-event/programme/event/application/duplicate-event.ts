import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { intentSubject } from "../../../../platform/intent/intent-subject.js";
import { CREATED_ID_REPLAY, OncePerIntent } from "../../../../platform/intent/once-per-intent.js";
import { Clock } from "../../../../platform/time/clock.js";
import type { CompanyScope } from "../../access/domain/company-scope.js";
import { ProgrammeDesk } from "../../shared/application/programme-desk.js";
import { CopiedSpaces } from "../../spaces/application/copied-spaces.js";
import type { EventChoices } from "../domain/entities/event-choices.js";
import type { Event } from "../domain/entities/event.js";
import { EventNotFoundError } from "../domain/errors/event-errors.js";
import { EVENT_FACTS } from "../domain/event-facts.js";
import { EventRepository } from "../domain/ports/event.repository.js";
import { choiceOf, EventChoiceReader } from "./event-choices.js";
import { EventRegistry } from "./event-registry.js";
import { eventFact } from "./event-support.js";

export interface DuplicateEventPayload {
  readonly legalEntityId: string;
  /** Le jour de la première séance de la copie ; `null` si l'événement n'en a pas. */
  readonly day: string | null;
  /** Vers une autre société : un lieu à elle, ou `null` pour le choisir plus tard. */
  readonly venueId: string | null;
}

export class DuplicateEventCommand {
  constructor(
    readonly id: string,
    readonly payload: DuplicateEventPayload,
    readonly staffUserId: string,
    readonly intentKey: string,
  ) {}
}

/**
 * Copie un événement en un brouillon isolé, à un autre jour.
 *
 * Dans la même société, le lieu, ses espaces et le thème suivent s'ils sont encore en
 * service. Vers une autre, ils ne suivent pas : ils appartiennent à la
 * première. Le fait est à la société d'arrivée et ne nomme pas celle de départ.
 */
@CommandHandler(DuplicateEventCommand)
export class DuplicateEventHandler implements ICommandHandler<DuplicateEventCommand, string> {
  constructor(
    private readonly desk: ProgrammeDesk,
    private readonly events: EventRepository,
    private readonly choices: EventChoiceReader,
    private readonly registry: EventRegistry,
    private readonly spaces: CopiedSpaces,
    private readonly intents: OncePerIntent,
    private readonly clock: Clock,
  ) {}

  execute(command: DuplicateEventCommand): Promise<string> {
    return this.intents.runSealed(
      {
        actorId: command.staffUserId,
        key: command.intentKey,
        gesture: "folie-event.event.duplicate",
        subject: intentSubject(command.id, command.payload),
      },
      CREATED_ID_REPLAY,
      (seal) => this.duplicate(command, seal),
    );
  }

  private async duplicate(
    { id, payload, staffUserId }: DuplicateEventCommand,
    seal: (id: string) => Promise<void>,
  ): Promise<string> {
    const { legalEntityId, day } = payload;
    const scope = await this.desk.scopeToCreateIn(legalEntityId, staffUserId);
    let copyId = "";
    await this.desk.write(async () => {
      const source = await this.events.load(id, scope);
      if (source === null) {
        throw new EventNotFoundError();
      }
      const choices = await this.choicesFor(source, payload, scope);
      const identity = await this.registry.identity(legalEntityId);
      const slug = await this.registry.freeSlug(source.title, identity.number, day);
      const copy = source.copyFor(
        identity,
        { day, slug, nextId: () => this.registry.nextId() },
        choices,
      );
      await this.events.save(copy, scope, this.clock.now());
      await this.spaces.copy(source.id, copy.id, scope);
      await seal(copy.id);
      copyId = copy.id;
      return eventFact(copy, EVENT_FACTS.drafted);
    });
    return copyId;
  }

  private async choicesFor(
    source: Event,
    { legalEntityId, venueId }: DuplicateEventPayload,
    scope: CompanyScope,
  ): Promise<EventChoices> {
    const asked = choiceOf(await this.choices.venue(venueId, scope));
    if (source.legalEntityId !== legalEntityId) {
      return { venue: asked, theme: null };
    }
    const held = source.toPersistence();
    const venue = choiceOf(await this.choices.venue(held.venueId, scope));
    const theme = choiceOf(await this.choices.theme(held.themeId, scope));
    return {
      venue: asked ?? (venue?.inService === true ? venue : null),
      theme: theme?.inService === true ? theme : null,
    };
  }
}
