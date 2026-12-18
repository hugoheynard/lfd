import type {
  FolieEventPreviewedDateView,
  FolieEventRecurringPreviewView,
} from "@lfd/backoffice-contracts";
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
      .map(({ day }) => day),
  };
}

function dateView({ event, seenVersion, effect }: DateEffect): FolieEventPreviewedDateView {
  return {
    id: event.id,
    number: event.number,
    day: event.originDay,
    version: seenVersion,
    reason: "reason" in effect ? effect.reason : null,
  };
}
