import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../../platform/database/unit-of-work.js";
import { Journal } from "../../../../../platform/journal/journal.js";
import { SeasonRepository } from "../domain/ports/season.repository.js";
import { SEASON_FACTS } from "../domain/season-facts.js";
import { mutateSeason } from "./season-support.js";

export class ArchiveSeasonCommand {
  constructor(readonly seasonId: string) {}
}

/** Archive une saison : elle se lit encore, ne change plus et ne reçoit plus de commande. */
@CommandHandler(ArchiveSeasonCommand)
export class ArchiveSeasonHandler implements ICommandHandler<ArchiveSeasonCommand, void> {
  constructor(
    private readonly seasons: SeasonRepository,
    private readonly journal: Journal,
    private readonly uow: UnitOfWork,
  ) {}

  execute(command: ArchiveSeasonCommand): Promise<void> {
    return mutateSeason(
      { seasons: this.seasons, journal: this.journal, uow: this.uow },
      command.seasonId,
      SEASON_FACTS.archived,
      (season) => (season.archive() ? {} : null),
    );
  }
}
