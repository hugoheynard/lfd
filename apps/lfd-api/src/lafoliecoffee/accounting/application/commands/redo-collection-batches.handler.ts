import { CommandBus, CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { intentSubject } from "../../../../platform/intent/intent-subject.js";
import { OncePerIntent } from "../../../../platform/intent/once-per-intent.js";
import {
  NoBatchToSendError,
  RedoDownloadedBatchError,
} from "../../domain/errors/collection-sending-errors.js";
import { ClosureBatchesReader } from "../../domain/ports/closure-batches.reader.js";
import { CollectionBatchLock } from "../../domain/ports/collection-batch-lock.js";
import { CollectionBatchRepository } from "../../domain/ports/collection-batch.repository.js";
import { constitutedBatchIds } from "../closure-batch-ids.js";
import { loadBatchOrFail } from "../collection-batch-support.js";
import { CREATED_IDS_REPLAY } from "../created-id-replay.js";
import { CancelCollectionBatchCommand } from "./cancel-collection-batch.command.js";
import { ConstituteCollectionBatchesCommand } from "./constitute-collection-batches.command.js";
import { RedoCollectionBatchesCommand } from "./redo-collection-batches.command.js";

/** Le nom stable du geste, dans le registre des intentions. */
const REDO_GESTURE = "accounting.redo-collection-batches";
/** Annuler puis préparer tient dans une transaction : plus longue que chacune seule. */
const REDO_TIMEOUT_MS = 20_000;

/**
 * **« Refaire le fichier »** (`plan-procedure-simplifiee.md`, § 2.4) : la sortie
 * d'un avis en échec, d'un mandat révoqué, d'un IBAN changé ou d'une échéance
 * passée.
 *
 * Les deux gestes existants — annuler, préparer — rejoignent UNE transaction :
 * si la préparation refuse, rien n'est annulé, et la clôture garde son fichier.
 *
 * **Une fois par intention** : rejoué, le geste annulerait le fichier neuf pour
 * en refaire un autre. La même clé rend les mêmes lots.
 */
@CommandHandler(RedoCollectionBatchesCommand)
export class RedoCollectionBatchesHandler implements ICommandHandler<
  RedoCollectionBatchesCommand,
  readonly string[]
> {
  constructor(
    private readonly closures: ClosureBatchesReader,
    private readonly lock: CollectionBatchLock,
    private readonly batches: CollectionBatchRepository,
    private readonly commands: CommandBus,
    private readonly uow: UnitOfWork,
    private readonly intents: OncePerIntent,
  ) {}

  execute(command: RedoCollectionBatchesCommand): Promise<readonly string[]> {
    return this.intents.runSealed(
      {
        actorId: command.staffUserId,
        key: command.intentKey,
        gesture: REDO_GESTURE,
        subject: intentSubject(command.legalEntityId, command.closesAt.toISOString()),
      },
      CREATED_IDS_REPLAY,
      (seal) =>
        this.uow.run(
          async () => {
            const made = await this.redo(command);
            await seal(made);
            return made;
          },
          { timeoutMs: REDO_TIMEOUT_MS },
        ),
    );
  }

  private async redo(command: RedoCollectionBatchesCommand): Promise<readonly string[]> {
    const { legalEntityId, closesAt, staffUserId } = command;
    const ids = await constitutedBatchIds(this.closures, legalEntityId, closesAt);
    if (ids.length === 0) {
      throw new NoBatchToSendError(closesAt);
    }
    for (const id of ids) {
      await this.lock.lock(id);
    }
    if (!command.notSentAttested) {
      await this.assertNeverDownloaded(ids);
    }
    for (const id of ids) {
      await this.commands.execute<CancelCollectionBatchCommand, void>(
        new CancelCollectionBatchCommand(id, staffUserId),
      );
    }
    return this.commands.execute<ConstituteCollectionBatchesCommand, readonly string[]>(
      new ConstituteCollectionBatchesCommand(
        legalEntityId,
        { kind: "staff", staffId: staffUserId },
        null,
        closesAt,
      ),
    );
  }

  /** @throws {RedoDownloadedBatchError} un fichier a été servi : il a pu partir. */
  private async assertNeverDownloaded(ids: readonly string[]): Promise<void> {
    const loaded = await Promise.all(ids.map((id) => loadBatchOrFail(this.batches, id)));
    const downloaded = loaded.filter((batch) => batch.toPersistence().lastDownloadedAt !== null);
    if (downloaded.length > 0) {
      throw new RedoDownloadedBatchError(downloaded.map((batch) => batch.id));
    }
  }
}
