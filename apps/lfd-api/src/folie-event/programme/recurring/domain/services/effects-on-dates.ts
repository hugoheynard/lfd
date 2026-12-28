import type { Event } from "../../../event/domain/entities/event.js";
import type { EventContent } from "../../../event/domain/entities/event-content.js";
import { occurrenceKey, type PlannedDay } from "./recurring-calendar.js";

/** Pourquoi une date ne suit pas, ou bloque. */
export type DateReason = "hand_edited" | "published" | "paused" | "cancelled";

export interface DateEffect {
  readonly event: Event;
  /** La version **avant** l'effet : celle que l'aperçu montre. */
  readonly seenVersion: number;
  readonly effect:
    | { readonly kind: "updated" | "set_aside" }
    /** `kept` : elle garde ce qu'elle dit. `blocking` : le changement la laisserait sans rendez-vous. */
    | { readonly kind: "kept" | "blocking"; readonly reason: DateReason };
}

export interface CalendarChange {
  readonly before: readonly PlannedDay[];
  readonly after: readonly PlannedDay[];
  /** Un réglage que les dates de ce créneau recopient a changé. */
  readonly recopied: (slotId: string) => boolean;
  readonly today: string;
}

/**
 * **Ce qu'un changement du rendez-vous fait à chaque date** (`plan-e1.md`,
 * § 5.5), et le fait : les événements rendus `updated` ou `set_aside` sont déjà
 * changés. L'aperçu les jette, la validation les enregistre ; les deux passent
 * ici, donc disent la même chose.
 *
 * Un créneau retiré sort ses jours du calendrier, comme une période raccourcie.
 *
 * N'y figure pas ce qui ne change pas : une date passée, écartée, ou que rien
 * de ce changement ne concerne.
 */
export function effectsOnDates(
  dates: readonly Event[],
  { before, after, recopied, today }: CalendarChange,
  contentFor: (event: Event, planned: PlannedDay) => EventContent,
): readonly DateEffect[] {
  const themeBefore = new Map(before.map((planned) => [occurrenceKey(planned), planned.themeId]));
  const plannedAfter = new Map(after.map((planned) => [occurrenceKey(planned), planned]));
  return dates.flatMap((event): readonly DateEffect[] => {
    const { occurrence } = event;
    if (occurrence === null || occurrence.day <= today || event.status === "archived") {
      return [];
    }
    const key = occurrenceKey(occurrence);
    const seenVersion = event.version;
    const reason = whyItStays(event);
    const planned = plannedAfter.get(key);
    if (planned === undefined) {
      return leavesTheCalendar(event, seenVersion, reason, themeBefore.has(key));
    }
    if (!recopied(occurrence.slotId) && themeBefore.get(key) === planned.themeId) {
      return [];
    }
    if (reason !== null) {
      return [{ event, seenVersion, effect: { kind: "kept", reason } }];
    }
    return event.rewrite(contentFor(event, planned))
      ? [{ event, seenVersion, effect: { kind: "updated" } }]
      : [];
  });
}

/** Annulée, elle reste visible hors du calendrier ; intacte, elle s'écarte ; sinon elle bloque. */
function leavesTheCalendar(
  event: Event,
  seenVersion: number,
  reason: DateReason | null,
  wasPlanned: boolean,
): readonly DateEffect[] {
  if (reason === null) {
    event.setAside("out_of_period", { evenIfEdited: false });
    return [{ event, seenVersion, effect: { kind: "set_aside" } }];
  }
  if (reason !== "cancelled") {
    return [{ event, seenVersion, effect: { kind: "blocking", reason } }];
  }
  return wasPlanned ? [{ event, seenVersion, effect: { kind: "kept", reason } }] : [];
}

function whyItStays(event: Event): DateReason | null {
  switch (event.status) {
    case "published":
    case "paused":
    case "cancelled":
      return event.status;
    case "draft":
    case "archived":
      return event.handEdited ? "hand_edited" : null;
  }
}
