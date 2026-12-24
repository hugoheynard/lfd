import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { LegalTexts } from "../../../../legal-texts/channels/gestures/index.js";
import { LEGAL_FACTS } from "../domain/legal-facts.js";
import { LegalDesk, type LegalTarget } from "./legal-desk.js";

export class PublishLegalTextCommand {
  constructor(
    readonly target: LegalTarget,
    readonly version: number,
    readonly staffUserId: string,
  ) {}
}

/** Met en ligne le brouillon enregistré, sous un numéro neuf qui ne changera plus. */
@CommandHandler(PublishLegalTextCommand)
export class PublishLegalTextHandler implements ICommandHandler<PublishLegalTextCommand, void> {
  constructor(
    private readonly desk: LegalDesk,
    private readonly texts: LegalTexts,
  ) {}

  execute({ target, version, staffUserId }: PublishLegalTextCommand): Promise<void> {
    return this.desk.write(target, staffUserId, LEGAL_FACTS.published, async (ref) => ({
      number: await this.texts.publish(ref, version, staffUserId),
    }));
  }
}
