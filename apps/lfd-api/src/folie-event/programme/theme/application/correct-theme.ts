import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { PosterLibrary } from "../../posters/domain/poster-library.js";
import { assertPosterKnown } from "../../posters/application/poster-support.js";
import { ProgrammeDesk } from "../../shared/application/programme-desk.js";
import type { ThemeInput } from "../domain/entities/theme.js";
import { ThemeRepository } from "../domain/ports/theme.repository.js";
import { THEME_FACTS } from "../domain/theme-facts.js";
import { changeTheme, themeFact } from "./theme-support.js";

export class CorrectThemeCommand {
  constructor(
    readonly id: string,
    readonly details: ThemeInput,
    readonly version: number,
    readonly staffUserId: string,
  ) {}
}

/** Enregistre la fiche entière ; identique, rien ne s'écrit. */
@CommandHandler(CorrectThemeCommand)
export class CorrectThemeHandler implements ICommandHandler<CorrectThemeCommand, void> {
  constructor(
    private readonly desk: ProgrammeDesk,
    private readonly themes: ThemeRepository,
    private readonly library: PosterLibrary,
  ) {}

  async execute(command: CorrectThemeCommand): Promise<void> {
    await assertPosterKnown(this.library, command.details.posterUrl);
    await changeTheme({ desk: this.desk, themes: this.themes }, command, (theme) => {
      const changes = theme.correct(command.details, command.version);
      return changes === null ? null : themeFact(theme, THEME_FACTS.detailsChanged, { changes });
    });
  }
}
