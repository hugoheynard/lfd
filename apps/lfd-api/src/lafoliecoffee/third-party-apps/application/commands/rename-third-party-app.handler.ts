import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { intentSubject } from "../../../../platform/intent/intent-subject.js";
import { NOTHING_TO_REPLAY, OncePerIntent } from "../../../../platform/intent/once-per-intent.js";
import { ThirdPartyAppListRepository } from "../../domain/ports/third-party-app-list.repository.js";
import { RenameThirdPartyAppCommand } from "./rename-third-party-app.command.js";

/** Le nom stable du geste, dans le registre des intentions. */
const RENAME_GESTURE = "third-party-apps.rename";

/**
 * **Renomme une application tierce** (`commande-particulier-reglee-en-boutique.md`, § 8.2).
 * Les commandes déjà passées gardent le nom copié à leur passation.
 *
 * @throws {ThirdPartyAppNotFoundError} @throws {InvalidThirdPartyAppListNameError}
 * @throws {ThirdPartyAppNameTakenError} @throws {ThirdPartyAppArchivedError}
 */
@CommandHandler(RenameThirdPartyAppCommand)
export class RenameThirdPartyAppHandler implements ICommandHandler<
  RenameThirdPartyAppCommand,
  void
> {
  constructor(
    private readonly lists: ThirdPartyAppListRepository,
    private readonly uow: UnitOfWork,
    private readonly intents: OncePerIntent,
  ) {}

  execute(command: RenameThirdPartyAppCommand): Promise<void> {
    return this.intents.runSealed(
      {
        actorId: command.staffId,
        key: command.intentKey,
        gesture: RENAME_GESTURE,
        subject: intentSubject(`third-party-app:${command.appId}`, command.name),
      },
      NOTHING_TO_REPLAY,
      (seal) =>
        this.uow.run(async () => {
          const list = await this.lists.load();
          list.rename(command.appId, command.name);
          await this.lists.save(list);
          await seal();
        }),
    );
  }
}
