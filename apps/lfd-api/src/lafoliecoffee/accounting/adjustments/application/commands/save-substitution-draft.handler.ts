import type { SubstitutionDraftSavedView } from "@lfd/contracts";
import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../../platform/database/unit-of-work.js";
import { IdGenerator } from "../../../../../platform/id/id-generator.js";
import { Clock } from "../../../../../platform/time/clock.js";
import { HandedOverNoteVersionReader } from "../../../../delivery-notes/domain/ports/handed-over-note-version.reader.js";
import { OrderEngagementReader as OrderEngagements } from "../../../../orders/supplement/domain/ports/order-engagement.reader.js";
import { AdjustmentDraft } from "../../domain/entities/adjustment-draft.js";
import {
  DraftChangedConcurrentlyError,
  DraftOnEngagedOrderError,
  DraftWithoutHandedOverNoteError,
} from "../../domain/errors/draft-errors.js";
import { AdjustmentDraftRepository } from "../../domain/ports/adjustment-draft.repository.js";
import {
  draftDocumentOf,
  SUBSTITUTION_DRAFT_GESTURE,
} from "../services/substitution-draft-document.js";
import { SaveSubstitutionDraftCommand } from "./save-substitution-draft.command.js";

/** La révision envoyée quand aucun brouillon n'a été lu. */
const NONE_READ = 0;

/**
 * **Enregistrer le brouillon** (`plan-prix-du-remplacement.md`, § 6.4 et
 * § 6.9, point 5). Hors transaction : la commande a un bon remis (sa
 * version est celle du début de la saisie) et n'est pas engagée. Puis une
 * transaction : le brouillon ouvert verrouillé, révisé par l'agrégat — une
 * saisie égale ne change rien, une saisie différente sur une révision
 * dépassée refuse —, ou ouvert s'il n'y en a pas et que rien n'a été lu.
 *
 * Un remplacement entier de la saisie : idempotent par nature.
 *
 * @throws {DraftWithoutHandedOverNoteError} @throws {DraftOnEngagedOrderError}
 * @throws {DraftChangedConcurrentlyError} un collègue est passé entre-temps.
 */
@CommandHandler(SaveSubstitutionDraftCommand)
export class SaveSubstitutionDraftHandler implements ICommandHandler<
  SaveSubstitutionDraftCommand,
  SubstitutionDraftSavedView
> {
  constructor(
    private readonly drafts: AdjustmentDraftRepository,
    private readonly notes: HandedOverNoteVersionReader,
    private readonly engagements: OrderEngagements,
    private readonly ids: IdGenerator,
    private readonly clock: Clock,
    private readonly uow: UnitOfWork,
  ) {}

  async execute(command: SaveSubstitutionDraftCommand): Promise<SubstitutionDraftSavedView> {
    const noteVersion = await this.notes.versionOf(command.orderId);
    if (noteVersion === null) {
      throw new DraftWithoutHandedOverNoteError();
    }
    if (await this.engagements.isEngaged(command.orderId)) {
      throw new DraftOnEngagedOrderError();
    }
    const payload = draftDocumentOf(command.payload);
    const at = this.clock.now();
    return this.uow.run(async () => {
      const found = await this.drafts.lockOpen(command.orderId, SUBSTITUTION_DRAFT_GESTURE);
      if (found === null && command.revision !== NONE_READ) {
        throw new DraftChangedConcurrentlyError();
      }
      const draft =
        found ??
        AdjustmentDraft.open({
          id: this.ids.next(),
          orderId: command.orderId,
          gesture: SUBSTITUTION_DRAFT_GESTURE,
          payload,
          noteContentVersion: noteVersion,
          staffId: command.staffUserId,
          at,
        });
      const revision =
        found === null
          ? draft.revision
          : draft.revise(payload, command.revision, command.staffUserId, at);
      await this.drafts.save(draft);
      return { id: draft.id, revision };
    });
  }
}
