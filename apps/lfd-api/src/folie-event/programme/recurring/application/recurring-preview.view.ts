import type { Event } from "../../event/domain/entities/event.js";
import type { DateEffect, DateReason } from "../domain/services/effects-on-dates.js";
import { awaitsPreparation, type PlannedDay } from "../domain/services/recurring-calendar.js";
import { daysTaken } from "./recurring-support.js";

export interface PreviewedDateView {
  readonly id: string;
  readonly number: string;
  readonly day: string | null;
  /** La version à renvoyer en validant. */
  readonly version: number;
  /** Pourquoi elle ne suit pas, ou bloque ; `null` si elle suit. */
  readonly reason: DateReason | null;
}

/** Une date que rien de ce changement ne concerne n'y figure pas. */
export interface RecurringPreviewView {
  readonly version: number;
  readonly updated: readonly PreviewedDateView[];
  /** Sorties du calendrier : archivées, elles reviennent si leur jour revient. */
  readonly setAside: readonly PreviewedDateView[];
  readonly kept: readonly PreviewedDateView[];
  /** Tant qu'il y en a, le changement est refusé. */
  readonly blocking: readonly PreviewedDateView[];
  /** Les jours qu'il faudra ensuite préparer. */
  readonly daysToPrepare: readonly string[];
}

export function recurringPreviewView({
  version,
  effects,
  calendar,
  dates,
  today,
}: {
  readonly version: number;
  readonly effects: readonly DateEffect[];
  readonly calendar: readonly PlannedDay[];
  readonly dates: readonly Event[];
  readonly today: string;
}): RecurringPreviewView {
  const of = (kind: DateEffect["effect"]["kind"]) =>
    effects.filter(({ effect }) => effect.kind === kind).map(dateView);
  const taken = daysTaken(dates);
  return {
    version,
    updated: of("updated"),
    setAside: of("set_aside"),
    kept: of("kept"),
    blocking: of("blocking"),
    daysToPrepare: calendar
      .filter((planned) => awaitsPreparation(planned, taken, today))
      .map(({ day }) => day),
  };
}

function dateView({ event, seenVersion, effect }: DateEffect): PreviewedDateView {
  return {
    id: event.id,
    number: event.number,
    day: event.originDay,
    version: seenVersion,
    reason: "reason" in effect ? effect.reason : null,
  };
}
