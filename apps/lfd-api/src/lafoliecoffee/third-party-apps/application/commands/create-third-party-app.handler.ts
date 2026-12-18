import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { IdGenerator } from "../../../../platform/id/id-generator.js";
import { intentSubject } from "../../../../platform/intent/intent-subject.js";
import { CREATED_ID_REPLAY, OncePerIntent } from "../../../../platform/intent/once-per-intent.js";
import { Clock } from "../../../../platform/time/clock.js";
import { ThirdPartyAppListRepository } from "../../domain/ports/third-party-app-list.repository.js";
import { CreateThirdPartyAppCommand } from "./create-third-party-app.command.js";

/** Le nom stable du geste, dans le registre des intentions. */
const CREATE_GESTURE = "third-party-apps.create";

/**
 * **Ajoute une application tierce à la liste** (`commande-particulier-reglee-en-boutique.md`, § 8.2) :
 * proposée aussitôt à la saisie du comptoir.
 *
 * @throws {InvalidThirdPartyAppListNameError} @throws {ThirdPartyAppNameTakenError}
 */
@CommandHandler(CreateThirdPartyAppCommand)
export class CreateThirdPartyAppHandler implements ICommandHandler<
  CreateThirdPartyAppCommand,
  string
> {
  constructor(
    private readonly lists: ThirdPartyAppListRepository,
    private readonly uow: UnitOfWork,
    private readonly intents: OncePerIntent,
    private readonly clock: Clock,
    private readonly ids: IdGenerator,
  ) {}

  execute(command: CreateThirdPartyAppCommand): Promise<string> {
    return this.intents.runSealed(
      {
        actorId: command.staffId,
        key: command.intentKey,
        gesture: CREATE_GESTURE,
        subject: intentSubject("third-party-app", command.name),
      },
      CREATED_ID_REPLAY,
      (seal) =>
        this.uow.run(async () => {
          const list = await this.lists.load();
          const app = list.add({
            id: this.ids.next(),
            name: command.name,
            createdAt: this.clock.now(),
            createdByStaffId: command.staffId,
          });
          await this.lists.save(list);
          await seal(app.id);
          return app.id;
        }),
    );
  }
}
