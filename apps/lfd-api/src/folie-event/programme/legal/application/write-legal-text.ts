import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import {
  LegalTexts,
  type LegalContentInput,
} from "../../../../legal-texts/channels/gestures/index.js";
import { LEGAL_FACTS } from "../domain/legal-facts.js";
import { LegalDesk, type LegalTarget } from "./legal-desk.js";

export class WriteLegalTextCommand {
  constructor(
    readonly target: LegalTarget,
    readonly content: LegalContentInput,
    readonly version: number,
    readonly staffUserId: string,
  ) {}
}

/** Enregistre le brouillon entier ; rien ne change en ligne. Identique, rien ne s'écrit. */
@CommandHandler(WriteLegalTextCommand)
export class WriteLegalTextHandler implements ICommandHandler<WriteLegalTextCommand, void> {
  constructor(
    private readonly desk: LegalDesk,
    private readonly texts: LegalTexts,
  ) {}

  execute({ target, content, version, staffUserId }: WriteLegalTextCommand): Promise<void> {
    return this.desk.write(target, staffUserId, LEGAL_FACTS.written, async (ref) =>
      (await this.texts.write(ref, content, version))
        ? { articles: content.articles.length }
        : null,
    );
  }
}
