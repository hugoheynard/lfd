import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { intentSubject } from "../../../../platform/intent/intent-subject.js";
import { NOTHING_TO_REPLAY, OncePerIntent } from "../../../../platform/intent/once-per-intent.js";
import { ThirdPartyAppListRepository } from "../../domain/ports/third-party-app-list.repository.js";
import { UnarchiveThirdPartyAppCommand } from "./unarchive-third-party-app.command.js";

/** Le nom stable du geste, dans le registre des intentions. */
const UNARCHIVE_GESTURE = "third-party-apps.unarchive";

/**
 * **Désarchive une application tierce** (`commande-particulier-reglee-en-boutique.md`, § 8.2) :
 * un nom archivé se désarchive, il ne se recrée pas — l'index unique de la
 * base le tient pour toutes les applications, archivées comprises.
 *
 * @throws {ThirdPartyAppNotFoundError} @throws {ThirdPartyAppNotArchivedError}
 */
@CommandHandler(UnarchiveThirdPartyAppCommand)
export class UnarchiveThirdPartyAppHandler implements ICommandHandler<
  UnarchiveThirdPartyAppCommand,
  void
> {
  constructor(
    private readonly lists: ThirdPartyAppListRepository,
    private readonly uow: UnitOfWork,
    private readonly intents: OncePerIntent,
  ) {}

  execute(command: UnarchiveThirdPartyAppCommand): Promise<void> {
    return this.intents.runSealed(
      {
        actorId: command.staffId,
        key: command.intentKey,
        gesture: UNARCHIVE_GESTURE,
        subject: intentSubject("third-party-app", command.appId),
      },
      NOTHING_TO_REPLAY,
      (seal) =>
        this.uow.run(async () => {
          const list = await this.lists.load();
          list.unarchive(command.appId);
          await this.lists.save(list);
          await seal();
        }),
    );
  }
}
