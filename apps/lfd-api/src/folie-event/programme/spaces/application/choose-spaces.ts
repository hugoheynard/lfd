import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { PlaceSpaces } from "../../../../seating/channels/places/index.js";
import { EVENT_FACTS, EVENT_SUBJECT } from "../../event/domain/event-facts.js";
import { RECURRING_FACTS, RECURRING_SUBJECT } from "../../recurring/domain/recurring-facts.js";
import { ProgrammeDesk, type ProgrammeFact } from "../../shared/application/programme-desk.js";
import { VENUE_SUBJECT } from "../../venue/domain/venue-facts.js";
import type { SpaceHolder } from "../domain/entities/space-choice.js";
import { SpaceHolderNotFoundError } from "../domain/errors/space-errors.js";
import { SpaceChoiceRepository } from "../domain/ports/space-choice.repository.js";
import { SpaceHolders, type HeldSpaces } from "../domain/ports/space-holders.js";

export class ChooseSpacesCommand {
  constructor(
    readonly holder: SpaceHolder,
    /** `null` : la date suit son événement récurrent. */
    readonly spaceIds: readonly string[] | null,
    readonly version: number,
    readonly staffUserId: string,
  ) {}
}

/** Dit où se tient un événement, ou toutes les dates d'un événement récurrent. */
@CommandHandler(ChooseSpacesCommand)
export class ChooseSpacesHandler implements ICommandHandler<ChooseSpacesCommand, void> {
  constructor(
    private readonly desk: ProgrammeDesk,
    private readonly holders: SpaceHolders,
    private readonly choices: SpaceChoiceRepository,
    private readonly spaces: PlaceSpaces,
  ) {}

  async execute({ holder, spaceIds, version, staffUserId }: ChooseSpacesCommand): Promise<void> {
    const { legalEntityIds } = await this.desk.scopeOf(staffUserId);
    await this.desk.write(async () => {
      const [held] = await this.holders.of([holder], legalEntityIds);
      if (held === undefined) {
        throw new SpaceHolderNotFoundError();
      }
      const { venueId, title } = held;
      const offered = await this.spaces.in(VENUE_SUBJECT, venueId === null ? [] : [venueId]);
      const choice = await this.choices.load(holder, held.legalEntityId);
      const changed =
        spaceIds === null
          ? choice.follow(held.recurringEventId !== null, version, title)
          : choice.choose(spaceIds, offered, version, title);
      if (!changed) {
        return null;
      }
      await this.choices.save(choice);
      const names = offered.filter(({ id }) => spaceIds?.includes(id)).map(({ name }) => name);
      return factOf(held, spaceIds === null ? null : names);
    });
  }
}

function factOf(held: HeldSpaces, spaces: readonly string[] | null): ProgrammeFact {
  const subject = {
    subjectId: held.holder.id,
    subjectLabel: held.title,
    legalEntityId: held.legalEntityId,
  };
  return held.number === null
    ? {
        ...subject,
        type: RECURRING_FACTS.spacesChosen,
        subjectType: RECURRING_SUBJECT,
        details: { spaces },
      }
    : {
        ...subject,
        type: EVENT_FACTS.spacesChosen,
        subjectType: EVENT_SUBJECT,
        details: { number: held.number, spaces },
      };
}
