import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { ProgrammeDesk } from "../../shared/application/programme-desk.js";
import { ThemeRepository } from "../domain/ports/theme.repository.js";
import { THEME_FACTS } from "../domain/theme-facts.js";
import { changeTheme, themeFact } from "./theme-support.js";

export class RestoreThemeCommand {
  constructor(
    readonly id: string,
    readonly version: number,
    readonly staffUserId: string,
  ) {}
}

/** Remet en service. Déjà fait, rien ne s'écrit. */
@CommandHandler(RestoreThemeCommand)
export class RestoreThemeHandler implements ICommandHandler<RestoreThemeCommand, void> {
  constructor(
    private readonly desk: ProgrammeDesk,
    private readonly themes: ThemeRepository,
  ) {}

  execute(command: RestoreThemeCommand): Promise<void> {
    return changeTheme({ desk: this.desk, themes: this.themes }, command, (theme) =>
      theme.restoreToService(command.version) ? themeFact(theme, THEME_FACTS.restored) : null,
    );
  }
}
