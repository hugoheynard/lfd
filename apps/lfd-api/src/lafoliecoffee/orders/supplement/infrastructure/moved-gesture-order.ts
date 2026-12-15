import { OrderStatus, type Prisma } from "../../../../platform/database/client/client.js";
import { GESTURE_SUPPLEMENT_KIND } from "./substitution-of-supplement.select.js";

/** La cause d'un doublon (CHECK `orders_cancellation_observed_cause_known`). */
export const DUPLICATE_CAUSE = "duplicate";

/**
 * **Un complément « geste commercial » ramené sur le bon de son origine** : sa
 * commande est annulée en doublon d'elle, son bon reste remis. Écrit UNE fois,
 * pour toutes les lectures qui doivent le taire ou le nommer. Aucune annulation
 * ordinaire ne rend cette forme : un complément naît remis, et elles refusent
 * une commande remise.
 */
export const MOVED_TO_NOTE = {
  status: OrderStatus.cancelled,
  cancellationObservedCause: DUPLICATE_CAUSE,
  supplementOf: { is: { kind: GESTURE_SUPPLEMENT_KIND } },
} as const satisfies Prisma.OrderWhereInput;

/** Toute commande, sauf un complément ramené : ce que l'espace client montre. */
export const NOT_MOVED_TO_NOTE = { NOT: MOVED_TO_NOTE } as const satisfies Prisma.OrderWhereInput;

/** Ce qu'il faut lire d'une commande pour la reconnaître ({@link isMovedToNote}). */
export const MOVED_TO_NOTE_SELECT = {
  status: true,
  cancellationObservedCause: true,
  supplementOf: { select: { kind: true } },
} as const satisfies Prisma.OrderSelect;

/** Les colonnes de {@link MOVED_TO_NOTE_SELECT}, lues. */
export interface MovedToNoteRow {
  readonly status: OrderStatus;
  readonly cancellationObservedCause: string | null;
  readonly supplementOf: { readonly kind: string } | null;
}

/** La même règle que {@link MOVED_TO_NOTE}, sur une ligne lue. */
export function isMovedToNote(row: MovedToNoteRow): boolean {
  return (
    row.status === OrderStatus.cancelled &&
    row.cancellationObservedCause === DUPLICATE_CAUSE &&
    row.supplementOf?.kind === GESTURE_SUPPLEMENT_KIND
  );
}
