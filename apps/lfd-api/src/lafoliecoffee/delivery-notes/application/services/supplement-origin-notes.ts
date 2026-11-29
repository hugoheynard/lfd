import { Injectable } from "@nestjs/common";

import {
  OriginNotesReader,
  type OriginNotes,
} from "../../../orders/supplement/domain/ports/origin-handed-over-note.reader.js";
import { FIRST_DELIVERY_NOTE_RANK } from "../../domain/entities/delivery-note.js";
import { DeliveryNoteRepository } from "../../domain/ports/delivery-note.repository.js";

/**
 * **Ce que les bons disent d'une commande d'origine** — l'adaptateur de
 * {@link OriginNotesReader} (`plan-pointage-avant-facture.md`, §§ 35 et 36) :
 * un bon vivant d'un rang supérieur au premier, et le bon remis du premier
 * envoi, ses lignes et son jour de réception. Une lecture, dans la
 * transaction de l'appelant s'il en a une.
 */
@Injectable()
export class SupplementOriginNotes extends OriginNotesReader {
  constructor(private readonly notes: DeliveryNoteRepository) {
    super();
  }

  async notesOf(orderId: string): Promise<OriginNotes> {
    const live = (await this.notes.loadForOrders([orderId])).filter((note) => note.isLive);
    const first = live.find(
      (note) => note.rank === FIRST_DELIVERY_NOTE_RANK && note.status === "handed_over",
    );
    const state = first?.toState();
    return {
      beyondFirst: live.some((note) => note.rank > FIRST_DELIVERY_NOTE_RANK),
      firstHandedOver:
        state === undefined
          ? null
          : {
              receivedOn: state.receivedOn,
              lines: state.lines.map(({ sku, quantity, saleUnit }) => ({
                sku,
                quantity,
                saleUnit,
              })),
            },
    };
  }
}
