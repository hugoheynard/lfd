import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../../platform/database/unit-of-work.js";
import { Journal } from "../../../../../platform/journal/journal.js";
import { SeasonRepository } from "../domain/ports/season.repository.js";
import { SEASON_FACTS } from "../domain/season-facts.js";
import { mutateSeason } from "./season-support.js";

export class RestoreSeasonCommand {
  constructor(readonly seasonId: string) {}
}

/** Remet en service une saison archivée. */
@CommandHandler(RestoreSeasonCommand)
export class RestoreSeasonHandler implements ICommandHandler<RestoreSeasonCommand, void> {
  constructor(
    private readonly seasons: SeasonRepository,
    private readonly journal: Journal,
    private readonly uow: UnitOfWork,
  ) {}

  execute(command: RestoreSeasonCommand): Promise<void> {
    return mutateSeason(
      { seasons: this.seasons, journal: this.journal, uow: this.uow },
      command.seasonId,
      SEASON_FACTS.restored,
      (season) => (season.restore() ? {} : null),
    );
  }
}
