import type { AdjustmentDraftResponse } from "@lfd/contracts";
import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { HandedOverNoteVersionReader } from "../../../../delivery-notes/domain/ports/handed-over-note-version.reader.js";
import { AdjustmentDraft } from "../../domain/entities/adjustment-draft.js";
import type { AdjustmentDraftPayload } from "../drafts/adjustment-draft-form.js";
import { AdjustmentDraftForms } from "../drafts/adjustment-draft-forms.js";
import { LiveDrafts } from "../services/live-drafts.js";
import { GetAdjustmentDraftQuery } from "./get-adjustment-draft.query.js";
import { AccountedOrderNotFoundError } from "../../../domain/errors/accounted-order-errors.js";
import { OrderNumbersReader } from "../../../domain/ports/order-numbers.reader.js";

/**
 * **Le brouillon vivant d'un geste** sur une commande
 * (`le-pointage-et-les-rattrapages.md`) — par la lecture nommée
 * `LiveDrafts` : ouvert, sur une commande pas encore engagée ; sinon `null`.
 * La saisie relue par la forme du geste. `noteChanged` dit que le bon remis
 * n'a plus la version du début de la saisie : les quantités ont été pensées
 * contre un bon qui n'existe plus, et la fenêtre le dit. Rien n'est écrit.
 *
 * @throws {AccountedOrderNotFoundError} aucun brouillon, et aucune commande à cet identifiant.
 * @throws {GestureDocumentUnreadableError} la saisie rangée ne se relit plus.
 */
@QueryHandler(GetAdjustmentDraftQuery)
export class GetAdjustmentDraftHandler implements IQueryHandler<
  GetAdjustmentDraftQuery,
  AdjustmentDraftResponse<AdjustmentDraftPayload>
> {
  constructor(
    private readonly drafts: LiveDrafts,
    private readonly forms: AdjustmentDraftForms,
    private readonly notes: HandedOverNoteVersionReader,
    private readonly orders: OrderNumbersReader,
  ) {}

  async execute(
    query: GetAdjustmentDraftQuery,
  ): Promise<AdjustmentDraftResponse<AdjustmentDraftPayload>> {
    const state = await this.drafts.of(query.orderId, query.gesture);
    if (state === null) {
      if ((await this.orders.numberOf(query.orderId)) === null) {
        throw new AccountedOrderNotFoundError(query.orderId);
      }
      return { draft: null };
    }
    const draft = AdjustmentDraft.rehydrate(state);
    return {
      draft: {
        id: state.id,
        revision: state.revision,
        payload: this.forms.of(state.gesture).payloadOf(state.payload),
        noteChanged: draft.noteChangedSince(await this.notes.versionOf(query.orderId)),
        updatedAt: state.updatedAt.toISOString(),
        updatedByStaffId: state.updatedByStaffId,
      },
    };
  }
}
