import type { SubstitutionDraftResponse } from "@lfd/contracts";
import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { HandedOverNoteVersionReader } from "../../../../delivery-notes/domain/ports/handed-over-note-version.reader.js";
import { AdjustmentDraft } from "../../domain/entities/adjustment-draft.js";
import { LiveDrafts } from "../services/live-drafts.js";
import {
  draftPayloadOf,
  SUBSTITUTION_DRAFT_GESTURE,
} from "../services/substitution-draft-document.js";
import { GetSubstitutionDraftQuery } from "./get-substitution-draft.query.js";

/**
 * **Le brouillon vivant d'une commande** (`plan-prix-du-remplacement.md`,
 * § 6.4) — par la lecture nommée `LiveDrafts` : ouvert, sur une commande
 * pas encore engagée ; sinon `null`. `noteChanged` dit que le bon remis n'a
 * plus la version du début de la saisie : les quantités ont été pensées
 * contre un bon qui n'existe plus, et la fenêtre le dit. Rien n'est écrit.
 *
 * @throws {GestureDocumentUnreadableError} la saisie rangée ne se relit plus.
 */
@QueryHandler(GetSubstitutionDraftQuery)
export class GetSubstitutionDraftHandler implements IQueryHandler<
  GetSubstitutionDraftQuery,
  SubstitutionDraftResponse
> {
  constructor(
    private readonly drafts: LiveDrafts,
    private readonly notes: HandedOverNoteVersionReader,
  ) {}

  async execute(query: GetSubstitutionDraftQuery): Promise<SubstitutionDraftResponse> {
    const state = await this.drafts.of(query.orderId, SUBSTITUTION_DRAFT_GESTURE);
    if (state === null) {
      return { draft: null };
    }
    const draft = AdjustmentDraft.rehydrate(state);
    return {
      draft: {
        id: state.id,
        revision: state.revision,
        payload: draftPayloadOf(state.payload),
        noteChanged: draft.noteChangedSince(await this.notes.versionOf(query.orderId)),
        updatedAt: state.updatedAt.toISOString(),
        updatedByStaffId: state.updatedByStaffId,
      },
    };
  }
}
