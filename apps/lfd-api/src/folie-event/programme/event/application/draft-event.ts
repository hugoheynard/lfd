import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { intentSubject } from "../../../../platform/intent/intent-subject.js";
import { CREATED_ID_REPLAY, OncePerIntent } from "../../../../platform/intent/once-per-intent.js";
import { Clock } from "../../../../platform/time/clock.js";
import { ProgrammeDesk } from "../../shared/application/programme-desk.js";
import type { LocalizedInput } from "../../shared/domain/localized-text.js";
import { Event } from "../domain/entities/event.js";
import { EVENT_FACTS } from "../domain/event-facts.js";
import { EventRepository } from "../domain/ports/event.repository.js";
import { choiceOf, EventChoiceReader } from "./event-choices.js";
import { EventRegistry } from "./event-registry.js";
import { eventFact } from "./event-support.js";

export interface DraftEventPayload {
  readonly legalEntityId: string;
  readonly title: LocalizedInput;
  readonly venueId: string | null;
  /** Son affiche et son texte sont COPIÉS : le modifier ensuite ne changera pas l'événement. */
  readonly themeId: string | null;
}

export class DraftEventCommand {
  constructor(
    readonly payload: DraftEventPayload,
    readonly staffUserId: string,
    readonly intentKey: string,
  ) {}
}

/** Commence un événement : un brouillon, son numéro et son adresse. Le reste se saisit ensuite. */
@CommandHandler(DraftEventCommand)
export class DraftEventHandler implements ICommandHandler<DraftEventCommand, string> {
  constructor(
    private readonly desk: ProgrammeDesk,
    private readonly events: EventRepository,
    private readonly choices: EventChoiceReader,
    private readonly registry: EventRegistry,
    private readonly intents: OncePerIntent,
    private readonly clock: Clock,
  ) {}

  execute(command: DraftEventCommand): Promise<string> {
    return this.intents.runSealed(
      {
        actorId: command.staffUserId,
        key: command.intentKey,
        gesture: "folie-event.event.draft",
        subject: intentSubject("folie-event-event", command.payload),
      },
      CREATED_ID_REPLAY,
      (seal) => this.draft(command, seal),
    );
  }

  private async draft(
    { payload, staffUserId }: DraftEventCommand,
    seal: (id: string) => Promise<void>,
  ): Promise<string> {
    const { legalEntityId, title } = payload;
    const scope = await this.desk.scopeToCreateIn(legalEntityId, staffUserId);
    const venue = await this.choices.venue(payload.venueId, scope);
    const theme = await this.choices.theme(payload.themeId, scope);
    let id = "";
    await this.desk.write(async () => {
      const identity = await this.registry.identity(legalEntityId);
      const event = Event.draft(
        identity,
        {
          title,
          text: theme?.text ?? null,
          posterUrl: theme?.posterUrl ?? null,
          slug: await this.registry.freeSlug(title.fr ?? "", identity.number),
          opensAt: null,
        },
        { venue: choiceOf(venue), theme: choiceOf(theme) },
      );
      await this.events.save(event, scope, this.clock.now());
      await seal(event.id);
      id = event.id;
      return eventFact(event, EVENT_FACTS.drafted);
    });
    return id;
  }
}
