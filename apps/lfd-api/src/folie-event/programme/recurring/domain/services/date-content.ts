import { localToInstant } from "@lfd/contracts";

import type { EventContent } from "../../../event/domain/entities/event-content.js";
import type { ThemeCopy } from "../../../event/domain/entities/event-origin.js";
import { sessionsFrom } from "../../../event/domain/entities/session-list.js";
import type { LocalizedText } from "../../../shared/domain/localized-text.js";
import { StartTimeMissingError } from "../errors/recurring-errors.js";
import { shownLook } from "../entities/recurring-look.js";
import type { RecurringSettings } from "../entities/recurring-settings.js";
import type { RecurringSlot } from "../entities/recurring-slots.js";
import { beforeStart } from "./before-start.js";

export const NO_THEME: ThemeCopy<LocalizedText> = { themeId: null, posterUrl: null, text: null };

/** @throws {StartTimeMissingError} la nuit du passage à l'heure d'été, ces jours nommés. */
export function assertStartTimesExist(
  times: readonly { readonly day: string; readonly startTime: string }[],
): void {
  const missing = times.filter(({ day, startTime }) => !startTimeExists(day, startTime));
  if (missing.length > 0) {
    throw new StartTimeMissingError(missing);
  }
}

export function startTimeExists(day: string, startTime: string): boolean {
  return localToInstant(day, startTime) !== null;
}

/**
 * **Ce qu'une date recopie** de son rendez-vous, de son créneau et de son thème, au jour donné.
 *
 * @throws {NonexistentLocalTimeError} l'heure n'existe pas cette nuit-là.
 */
export function dateContent(
  { settings, venueId }: { readonly settings: RecurringSettings; readonly venueId: string },
  date: {
    readonly slot: RecurringSlot;
    readonly day: string;
    readonly slug: string;
    readonly theme: ThemeCopy<LocalizedText>;
  },
  nextId: () => string,
): EventContent {
  const sessions = sessionsFrom([], [{ ...sessionOfSlot(date.slot), day: date.day }], nextId);
  const startsAt = sessions[0]?.startsAt ?? null;
  const before = (minutes: number | null) =>
    minutes === null || startsAt === null ? null : beforeStart(startsAt, minutes);
  return {
    details: {
      title: date.slot.title ?? settings.title,
      ...shownLook(date.theme, date.slot, settings),
      // Celle du thème se lit en direct : la date n'en recopie aucune.
      posterColor: null,
      slug: date.slug,
      opensAt: before(settings.opensMinutesBefore),
      venueId,
      minimumAge: settings.minimumAge,
      entryConditions: settings.entryConditions,
      needsSeatingPlan: settings.needsSeatingPlan,
      sellsAfterStart: settings.sellsAfterStart,
    },
    sessions,
    ticketTypes: settings.ticketTypes.map(
      ({ salesOpenMinutesBefore, salesCloseMinutesBefore, ...type }) => ({
        ...type,
        id: nextId(),
        templateId: type.id,
        salesOpenAt: before(salesOpenMinutesBefore),
        salesCloseAt: before(salesCloseMinutesBefore),
        steps: [],
      }),
    ),
    payment: settings.payment,
  };
}

function sessionOfSlot({
  startTime,
  durationMinutes,
  doorsMinutesBefore,
  capacity,
}: RecurringSlot) {
  return { startTime, durationMinutes, doorsMinutesBefore, capacity };
}
