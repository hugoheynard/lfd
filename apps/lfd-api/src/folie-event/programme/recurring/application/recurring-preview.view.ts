import type {
  FolieEventPreviewedDateView,
  FolieEventRecurringPreviewView,
} from "@lfd/backoffice-contracts";
import { instantToLocal } from "@lfd/contracts";

import type { Event } from "../../event/domain/entities/event.js";
import type { DateEffect } from "../domain/services/effects-on-dates.js";
import { awaitsPreparation, type PlannedDay } from "../domain/services/recurring-calendar.js";
import { daysTaken } from "./recurring-support.js";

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
}): FolieEventRecurringPreviewView {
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
      .map(({ day, startTime }) => ({ day, startTime })),
  };
}

function dateView({ event, seenVersion, effect }: DateEffect): FolieEventPreviewedDateView {
  return {
    id: event.id,
    number: event.number,
    day: event.originDay,
    startTime: startTimeOf(event),
    version: seenVersion,
    reason: "reason" in effect ? effect.reason : null,
  };
}

/** L'aperçu a pu réécrire la date en mémoire : elle dit alors sa nouvelle heure. */
function startTimeOf(event: Event): string | null {
  const [first] = event.toPersistence().sessions;
  return first === undefined ? null : instantToLocal(first.startsAt).time;
}
