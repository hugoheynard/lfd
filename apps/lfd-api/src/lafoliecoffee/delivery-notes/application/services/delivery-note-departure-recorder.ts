import { Injectable, Logger } from "@nestjs/common";

import { OrderBasketDiscountsReader } from "../../../orders/domain/ports/order-basket-discounts.reader.js";
import type { DeliveryNote } from "../../domain/entities/delivery-note.js";
import { DeliveryNoteDiscountWriter } from "../../domain/ports/delivery-note-discount.writer.js";
import {
  deliveryNoteDiscountPartsOf,
  type DeliveryNoteDiscountPart,
} from "../../domain/services/delivery-note-discount-parts.js";

/**
 * **Au départ d'un bon, ses parts par remise** (plan des promotions, § 18.2,
 * lot M4) : quand un bon passe `handed_over`, chaque remise de sa commande
 * y reçoit sa part (`delivery_note_discounts`), rejouée sur ses lignes par
 * le domaine.
 *
 * Appelé par l'alignement qui remet le bon, dans son unité de travail, après
 * l'écriture du bon. Un bon pas encore parti n'en a pas : ses lignes peuvent
 * encore changer.
 *
 * Rien n'est inventé : un bon dont les remises rejouées ne redonnent pas
 * l'en-tête, ou dont la commande n'est pas reprise, n'a pas de part — c'est
 * écrit au journal, et la remise du bon reste lisible dans ses colonnes.
 */
@Injectable()
export class DeliveryNoteDepartureRecorder {
  private readonly logger = new Logger(DeliveryNoteDepartureRecorder.name);

  constructor(
    private readonly discounts: OrderBasketDiscountsReader,
    private readonly writer: DeliveryNoteDiscountWriter,
  ) {}

  async recordIfDeparted(note: DeliveryNote): Promise<void> {
    if (note.status !== "handed_over") {
      return;
    }
    const parts = await this.partsOf(note);
    if (parts.length > 0) {
      await this.writer.record(note.toState().id, parts);
    }
  }

  /**
   * **Les parts d'un bon remis dont le livré vient d'être corrigé**
   * (`plan-pointage-avant-facture.md`, § 34, B2) : rejouées sur ses lignes
   * neuves, elles REMPLACENT les anciennes — aucune, si le bon corrigé n'a
   * plus de remise. Dans l'unité de la correction, avant que le bon ne fige
   * sa version : la version figée porte les parts neuves.
   */
  async rewriteAfterCorrection(note: DeliveryNote): Promise<void> {
    await this.writer.replaceForNote(note.toState().id, await this.partsOf(note));
  }

  /** Les parts du bon, rejouées sur ses lignes ; aucune sans remise ou sans recomposition. */
  private async partsOf(note: DeliveryNote): Promise<readonly DeliveryNoteDiscountPart[]> {
    const state = note.toState();
    if (state.terms === null || state.terms.discountCents === 0) {
      return [];
    }
    const parts = deliveryNoteDiscountPartsOf(
      state,
      await this.discounts.discountsOf(state.orderId),
    );
    if (parts.kind === "unrecorded") {
      this.logger.warn(
        `Bon de livraison ${state.number} (commande ${state.orderId}) remis sans part de remise : ` +
          `${parts.reason}. Sa remise reste lisible dans ses colonnes ; rien n'a été inventé.`,
      );
      return [];
    }
    return parts.parts;
  }
}
