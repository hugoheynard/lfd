import type { GestureSupplement } from "../../../orders/supplement/domain/ports/gesture-supplements.reader.js";
import type { OrderSubstitution } from "../../../orders/supplement/domain/ports/order-substitutions.reader.js";
import type { OrderSupplementLinkRecord } from "../../../orders/supplement/domain/ports/order-supplement-links.reader.js";
import type { DeliveryNoteState } from "../../domain/entities/delivery-note.js";
import type { OrderCorrectionRecord } from "../../domain/ports/order-corrections.reader.js";
import { gesturedElsewhereOf } from "../../domain/services/gesture-supplement-coverage.js";
import {
  noteAdjustmentHeadingOf,
  type NoteAdjustmentHeading,
} from "../../domain/services/note-adjustment-heading.js";
import {
  replacingCeilingOf,
  replacingOf,
  substitutedOnNote,
  type ReplacingMention,
} from "../../domain/services/substitution-mentions.js";
import {
  undeliveredOf,
  type OrderedLine,
  type UndeliveredLine,
} from "../../domain/services/undelivered-lines.js";

/** Ce que le papier d'un bon dit sous son tableau. */
export interface NoteMentions {
  readonly undelivered: readonly UndeliveredLine[];
  readonly replacing: readonly ReplacingMention[];
  /** La remise de plafond du complément de remplacement, HT ; `null` sans remise. */
  readonly replacingCeilingCents: number | null;
  /** Ce que le bon dit d'un rattrapage, en tête ; `null` sans rattrapage. */
  readonly adjustmentHeading: NoteAdjustmentHeading | null;
}

/** Le lien d'un complément « geste commercial ». */
export const GESTURE_LINK = "gesture";

/** Ce que les commandes et les bons publient des rattrapages de ces commandes. */
export interface AdjustmentReadings {
  readonly substitutions: readonly OrderSubstitution[];
  readonly links: readonly OrderSupplementLinkRecord[];
  readonly corrections: readonly OrderCorrectionRecord[];
  /** Les compléments « geste commercial » et leurs articles. */
  readonly gestures: readonly GestureSupplement[];
}

/** Les mentions d'un bon, lues sur sa commande, ses bons frères et ses rattrapages. */
export function mentionsOn(
  ordered: readonly OrderedLine[],
  notes: readonly DeliveryNoteState[],
  note: DeliveryNoteState,
  { substitutions, links, corrections, gestures }: AdjustmentReadings,
): NoteMentions {
  return {
    undelivered: undeliveredOf(
      ordered,
      notes,
      note,
      substitutedOnNote(substitutions, note),
      gesturedElsewhereOf(gestures, note.orderId),
    ),
    replacing: replacingOf(substitutions, note),
    replacingCeilingCents: replacingCeilingOf(substitutions, note),
    adjustmentHeading: noteAdjustmentHeadingOf(note, links, corrections),
  };
}
