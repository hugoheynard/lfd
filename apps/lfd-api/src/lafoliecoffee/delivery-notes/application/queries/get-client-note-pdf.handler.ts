import { type IQueryHandler, QueryHandler } from "@nestjs/cqrs";

import { OrderAccessReader } from "../../../orders/domain/ports/order-access.reader.js";
import { ensureOrderVisible } from "../../../orders/domain/services/order-access.js";
import type { DeliveryNoteStatus } from "../../domain/entities/delivery-note.js";
import { DeliveryNoteNotFoundError } from "../../domain/errors/delivery-note-errors.js";
import {
  deliveryNotePdfFileName,
  renderClientNotePdf,
} from "../../domain/services/delivery-note-pdf.js";
import { clientNoteOf } from "../../domain/services/delivery-note-sheet.js";
import {
  type DeliveryNotePdf,
  DeliveryNoteDocuments,
} from "../services/delivery-note-documents.js";
import { GetClientNotePdfQuery } from "./get-client-note-pdf.query.js";

/** Le mot qui désigne, dans une route client, « le BL de la remise ». */
const HANDED_OVER: DeliveryNoteStatus = "handed_over";

/**
 * Sert au client le BL **remis** de sa commande, chiffré.
 *
 * Le mur est celui du bon de commande (`ensureOrderVisible`, la même règle) :
 * une commande d'une autre société — ou un BL pas encore remis — rend le même
 * 404, qui ne dit pas qu'un numéro existe. Un BL prévu ou préparé n'est pas
 * encore un fait que le client peut opposer : il n'a rien reçu.
 *
 * Une commande n'a qu'un BL remis : le reste d'un départ incomplet devient
 * une nouvelle commande, avec son propre BL.
 */
@QueryHandler(GetClientNotePdfQuery)
export class GetClientNotePdfHandler implements IQueryHandler<
  GetClientNotePdfQuery,
  DeliveryNotePdf
> {
  constructor(
    private readonly access: OrderAccessReader,
    private readonly documents: DeliveryNoteDocuments,
  ) {}

  async execute(query: GetClientNotePdfQuery): Promise<DeliveryNotePdf> {
    const { owned, head, billing } = await this.documents.order(query.orderId);
    const role =
      owned.companyId === null ? null : await this.access.accessToOrder(query.actorUserId, owned);
    ensureOrderVisible(owned, query.actorUserId, role, query.orderId);

    const notes = await this.documents.listFor(query.orderId);
    const handedOver = notes.filter((note) => note.status === HANDED_OVER);
    const state = handedOver.at(-1);
    if (state === undefined) {
      throw new DeliveryNoteNotFoundError(query.orderId, "remis");
    }
    const parts = await this.documents.partsOf([state.id]);
    const note = clientNoteOf(state, head, billing, parts.get(state.id));
    const { undelivered, replacing, replacingCeilingCents, adjustmentHeading } =
      await this.documents.mentionsOf(owned.view.lines, notes, state);
    const bytes = await renderClientNotePdf(
      note,
      await this.documents.art(),
      undelivered,
      replacing,
      replacingCeilingCents,
      adjustmentHeading ?? undefined,
    );
    return { bytes, fileName: deliveryNotePdfFileName(note) };
  }
}
