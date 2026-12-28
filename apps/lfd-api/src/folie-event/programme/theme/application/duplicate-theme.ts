import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { IdGenerator } from "../../../../platform/id/id-generator.js";
import { intentSubject } from "../../../../platform/intent/intent-subject.js";
import { CREATED_ID_REPLAY, OncePerIntent } from "../../../../platform/intent/once-per-intent.js";
import { ProgrammeDesk } from "../../shared/application/programme-desk.js";
import { ThemeNotFoundError } from "../domain/errors/theme-errors.js";
import { ThemeRepository } from "../domain/ports/theme.repository.js";
import { THEME_FACTS } from "../domain/theme-facts.js";
import { themeFact } from "./theme-support.js";

export class DuplicateThemeCommand {
  constructor(
    readonly id: string,
    readonly legalEntityId: string,
    readonly staffUserId: string,
    readonly intentKey: string,
  ) {}
}

/**
 * Copie le thème vers une autre société, pour ne pas le ressaisir. Les deux
 * sociétés doivent être gérées. Le fait appartient à celle d'arrivée et ne
 * nomme pas celle de départ : qui ne gère que la première n'a pas à la lire.
 */
@CommandHandler(DuplicateThemeCommand)
export class DuplicateThemeHandler implements ICommandHandler<DuplicateThemeCommand, string> {
  constructor(
    private readonly desk: ProgrammeDesk,
    private readonly themes: ThemeRepository,
    private readonly ids: IdGenerator,
    private readonly intents: OncePerIntent,
  ) {}

  execute(command: DuplicateThemeCommand): Promise<string> {
    return this.intents.runSealed(
      {
        actorId: command.staffUserId,
        key: command.intentKey,
        gesture: "folie-event.theme.duplicate",
        subject: intentSubject(command.id, command.legalEntityId),
      },
      CREATED_ID_REPLAY,
      (seal) => this.duplicate(command, seal),
    );
  }

  private async duplicate(
    { id, legalEntityId, staffUserId }: DuplicateThemeCommand,
    seal: (id: string) => Promise<void>,
  ): Promise<string> {
    const scope = await this.desk.scopeToCreateIn(legalEntityId, staffUserId);
    const copyId = this.ids.next();
    await this.desk.write(async () => {
      const source = await this.themes.load(id, scope);
      if (source === null) {
        throw new ThemeNotFoundError();
      }
      const copy = source.copyFor({ id: copyId, legalEntityId });
      await this.themes.save(copy, scope);
      await seal(copyId);
      return themeFact(copy, THEME_FACTS.declared);
    });
    return copyId;
  }
}
