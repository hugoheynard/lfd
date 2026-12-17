import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { Clock } from "../../../../platform/time/clock.js";
import { assertPosterKnown } from "../../posters/application/poster-support.js";
import { PosterLibrary } from "../../posters/domain/poster-library.js";
import { ProgrammeDesk } from "../../shared/application/programme-desk.js";
import type { EventDetailsInput } from "../domain/entities/event-details.js";
import { EVENT_FACTS } from "../domain/event-facts.js";
import { EventRepository } from "../domain/ports/event.repository.js";
import { choiceOf, EventChoiceReader } from "./event-choices.js";
import { changeEvent, eventFact } from "./event-support.js";

export interface EventDetailsPayload extends EventDetailsInput {
  readonly venueId: string | null;
  /** Changer de thème ne recopie rien ici : l'écran envoie l'affiche et le texte voulus. */
  readonly themeId: string | null;
}

export class CorrectEventDetailsCommand {
  constructor(
    readonly id: string,
    readonly details: EventDetailsPayload,
    readonly version: number,
    readonly staffUserId: string,
  ) {}
}

/** Enregistre la fiche : textes, affiche, adresse, ouverture, lieu et thème. */
@CommandHandler(CorrectEventDetailsCommand)
export class CorrectEventDetailsHandler implements ICommandHandler<
  CorrectEventDetailsCommand,
  void
> {
  constructor(
    private readonly desk: ProgrammeDesk,
    private readonly events: EventRepository,
    private readonly choices: EventChoiceReader,
    private readonly library: PosterLibrary,
    private readonly clock: Clock,
  ) {}

  async execute(command: CorrectEventDetailsCommand): Promise<void> {
    const { venueId, themeId, ...details } = command.details;
    await assertPosterKnown(this.library, details.posterUrl);
    const scope = await this.desk.scopeOf(command.staffUserId);
    await changeEvent(
      { desk: this.desk, events: this.events, clock: this.clock },
      command,
      async (event) => {
        const venue = choiceOf(await this.choices.venue(venueId, scope));
        const theme = choiceOf(await this.choices.theme(themeId, scope));
        const changes = event.correct(details, { venue, theme }, command.version);
        return changes === null
          ? null
          : eventFact(event, EVENT_FACTS.detailsChanged, {
              changes: await this.choices.named(changes, scope),
            });
      },
    );
  }
}
