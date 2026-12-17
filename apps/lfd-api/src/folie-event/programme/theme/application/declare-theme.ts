import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { IdGenerator } from "../../../../platform/id/id-generator.js";
import { intentSubject } from "../../../../platform/intent/intent-subject.js";
import { CREATED_ID_REPLAY, OncePerIntent } from "../../../../platform/intent/once-per-intent.js";
import { PosterLibrary } from "../../posters/domain/poster-library.js";
import { assertPosterKnown } from "../../posters/application/poster-support.js";
import { ProgrammeDesk } from "../../shared/application/programme-desk.js";
import { Theme, type ThemeInput } from "../domain/entities/theme.js";
import { ThemeRepository } from "../domain/ports/theme.repository.js";
import { THEME_FACTS } from "../domain/theme-facts.js";
import { themeFact } from "./theme-support.js";

export class DeclareThemeCommand {
  constructor(
    readonly legalEntityId: string,
    readonly details: ThemeInput,
    readonly staffUserId: string,
    readonly intentKey: string,
  ) {}
}

/** Crée le thème dans une société en service que la personne gère. Le double clic n'en crée qu'un. */
@CommandHandler(DeclareThemeCommand)
export class DeclareThemeHandler implements ICommandHandler<DeclareThemeCommand, string> {
  constructor(
    private readonly desk: ProgrammeDesk,
    private readonly themes: ThemeRepository,
    private readonly library: PosterLibrary,
    private readonly ids: IdGenerator,
    private readonly intents: OncePerIntent,
  ) {}

  execute(command: DeclareThemeCommand): Promise<string> {
    return this.intents.runSealed(
      {
        actorId: command.staffUserId,
        key: command.intentKey,
        gesture: "folie-event.theme.declare",
        subject: intentSubject("folie-event-theme", command.legalEntityId, command.details),
      },
      CREATED_ID_REPLAY,
      (seal) => this.declare(command, seal),
    );
  }

  private async declare(
    command: DeclareThemeCommand,
    seal: (id: string) => Promise<void>,
  ): Promise<string> {
    const { legalEntityId, details, staffUserId } = command;
    const scope = await this.desk.scopeToCreateIn(legalEntityId, staffUserId);
    const theme = Theme.declare({ id: this.ids.next(), legalEntityId }, details);
    await assertPosterKnown(this.library, theme.posterUrl);
    await this.desk.write(async () => {
      await this.themes.save(theme, scope);
      await seal(theme.id);
      return themeFact(theme, THEME_FACTS.declared);
    });
    return theme.id;
  }
}
