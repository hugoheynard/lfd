import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { intentSubject } from "../../../../platform/intent/intent-subject.js";
import { NOTHING_TO_REPLAY, OncePerIntent } from "../../../../platform/intent/once-per-intent.js";
import { Clock } from "../../../../platform/time/clock.js";
import { ThirdPartyAppListRepository } from "../../domain/ports/third-party-app-list.repository.js";
import { ArchiveThirdPartyAppCommand } from "./archive-third-party-app.command.js";

/** Le nom stable du geste, dans le registre des intentions. */
const ARCHIVE_GESTURE = "third-party-apps.archive";

/**
 * **Archive une application tierce** (`commande-particulier-reglee-en-boutique.md`, § 8.2) :
 * elle ne s'efface pas — une commande en garde l'id —, elle n'est plus
 * proposée, et son nom reste pris jusqu'à ce qu'elle soit désarchivée.
 *
 * @throws {ThirdPartyAppNotFoundError} @throws {ThirdPartyAppArchivedError}
 */
@CommandHandler(ArchiveThirdPartyAppCommand)
export class ArchiveThirdPartyAppHandler implements ICommandHandler<
  ArchiveThirdPartyAppCommand,
  void
> {
  constructor(
    private readonly lists: ThirdPartyAppListRepository,
    private readonly uow: UnitOfWork,
    private readonly intents: OncePerIntent,
    private readonly clock: Clock,
  ) {}

  execute(command: ArchiveThirdPartyAppCommand): Promise<void> {
    return this.intents.runSealed(
      {
        actorId: command.staffId,
        key: command.intentKey,
        gesture: ARCHIVE_GESTURE,
        subject: intentSubject("third-party-app", command.appId),
      },
      NOTHING_TO_REPLAY,
      (seal) =>
        this.uow.run(async () => {
          const list = await this.lists.load();
          list.archive(command.appId, this.clock.now());
          await this.lists.save(list);
          await seal();
        }),
    );
  }
}
