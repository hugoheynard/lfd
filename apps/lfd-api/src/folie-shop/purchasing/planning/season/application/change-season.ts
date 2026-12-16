import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../../platform/database/unit-of-work.js";
import { Journal } from "../../../../../platform/journal/journal.js";
import type { SeasonDetails } from "../domain/entities/season.js";
import { SeasonRepository } from "../domain/ports/season.repository.js";
import { SEASON_FACTS } from "../domain/season-facts.js";
import { mutateSeason } from "./season-support.js";

export class ChangeSeasonCommand {
  constructor(
    readonly seasonId: string,
    readonly details: SeasonDetails,
  ) {}
}

/** Corrige le code ou les dates d'une saison en service. */
@CommandHandler(ChangeSeasonCommand)
export class ChangeSeasonHandler implements ICommandHandler<ChangeSeasonCommand, void> {
  constructor(
    private readonly seasons: SeasonRepository,
    private readonly journal: Journal,
    private readonly uow: UnitOfWork,
  ) {}

  execute(command: ChangeSeasonCommand): Promise<void> {
    return mutateSeason(
      { seasons: this.seasons, journal: this.journal, uow: this.uow },
      command.seasonId,
      SEASON_FACTS.detailsChanged,
      (season) => (season.changeDetails(command.details) ? { ...season.days } : null),
    );
  }
}
