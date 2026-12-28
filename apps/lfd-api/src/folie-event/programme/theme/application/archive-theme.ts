import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { ProgrammeDesk } from "../../shared/application/programme-desk.js";
import { ThemeRepository } from "../domain/ports/theme.repository.js";
import { THEME_FACTS } from "../domain/theme-facts.js";
import { changeTheme, themeFact } from "./theme-support.js";

export class ArchiveThemeCommand {
  constructor(
    readonly id: string,
    readonly version: number,
    readonly staffUserId: string,
  ) {}
}

/** Retire du choix, sans rien effacer. Déjà fait, rien ne s'écrit. */
@CommandHandler(ArchiveThemeCommand)
export class ArchiveThemeHandler implements ICommandHandler<ArchiveThemeCommand, void> {
  constructor(
    private readonly desk: ProgrammeDesk,
    private readonly themes: ThemeRepository,
  ) {}

  execute(command: ArchiveThemeCommand): Promise<void> {
    return changeTheme({ desk: this.desk, themes: this.themes }, command, (theme) =>
      theme.archive(command.version) ? themeFact(theme, THEME_FACTS.archived) : null,
    );
  }
}
