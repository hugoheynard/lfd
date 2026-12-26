import type { ClientNote } from "@lfd/backoffice-contracts";
import { Injectable } from "@nestjs/common";

import type { OwnedOrder } from "../../../orders/domain/ports/order.reader.js";
import type { DeliveryNoteState, DeliveryNoteStatus } from "../../domain/entities/delivery-note.js";
import {
  HandedOverClientNotesReader,
  type HandedOverClientNote,
} from "../../domain/ports/handed-over-client-notes.reader.js";
import {
  clientNoteOnOrder,
  DeliveryNoteDocuments,
  orderPartsOf,
} from "./delivery-note-documents.js";

const HANDED_OVER: DeliveryNoteStatus = "handed_over";

/**
 * La marque du bon sur chaque ligne composée, dans le même ordre : le papier du bon ne
 * la porte pas, et un article payé et offert ne se distingue pas sans elle.
 */
function withGiftMarks(note: DeliveryNoteState, composed: ClientNote): HandedOverClientNote {
  return {
    ...composed,
    lines: composed.lines.map((line, index) => {
      const gift = note.lines[index]?.gift;
      return gift === undefined ? line : { ...line, gift };
    }),
  };
}

/** Les bons remis, composés par le compositeur même du bon de livraison client. */
@Injectable()
export class HandedOverClientNotes extends HandedOverClientNotesReader {
  constructor(private readonly documents: DeliveryNoteDocuments) {
    super();
  }

  async notesOf(owned: OwnedOrder): Promise<readonly HandedOverClientNote[]> {
    const order = orderPartsOf(owned);
    const notes = await this.documents.listFor(order.head.orderId);
    const delivered = notes.filter((note) => note.status === HANDED_OVER);
    const parts = await this.documents.partsOf(delivered.map((note) => note.id));
    return delivered.map((note) =>
      withGiftMarks(note, clientNoteOnOrder(note, order, parts.get(note.id))),
    );
  }
}
