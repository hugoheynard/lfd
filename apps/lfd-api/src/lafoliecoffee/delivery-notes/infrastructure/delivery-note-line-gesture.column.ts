import { orderLineGestureSchema } from "@lfd/contracts";

import { Prisma } from "../../../platform/database/client/client.js";
import { TechnicalError } from "../../../platform/shared/errors/app-error.js";
import type { DeliveryNoteLineGesture } from "../domain/value-objects/delivery-note-line.js";

/** La colonne `delivery_note_line.gesture` ne tient pas sa forme. */
export class StoredDeliveryNoteLineGestureUnreadableError extends TechnicalError {
  constructor(sku: string) {
    super(
      "delivery_note.line_gesture_unreadable",
      `Le geste commercial de l'article ${sku} sur un bon de livraison est illisible. La base a été ` +
        "modifiée hors du code : n'imprimez pas ce bon, et prévenez l'équipe technique.",
    );
  }
}

/**
 * Lit `delivery_note_line.gesture`. Refuse plutôt que de se taire : un bon
 * relu sans son geste le perdrait à la prochaine impression.
 *
 * @throws {StoredDeliveryNoteLineGestureUnreadableError} forme hors du contrat.
 */
export function deliveryNoteLineGestureOf(sku: string, value: unknown): DeliveryNoteLineGesture {
  const parsed = orderLineGestureSchema.safeParse(value);
  if (!parsed.success) {
    throw new StoredDeliveryNoteLineGestureUnreadableError(sku);
  }
  return parsed.data;
}

/** Le geste, tel que la colonne l'écrit ; `NULL` sans geste. */
export function deliveryNoteLineGestureColumnOf(gesture: DeliveryNoteLineGesture | undefined) {
  if (gesture === undefined) {
    return Prisma.DbNull;
  }
  const { mode, value, chainUnitMillicents, reasonCode } = gesture;
  return { mode, ...(value === undefined ? {} : { value }), chainUnitMillicents, reasonCode };
}
