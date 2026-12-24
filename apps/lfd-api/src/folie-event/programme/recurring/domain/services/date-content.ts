import { localToInstant } from "@lfd/contracts";

import type { EventContent } from "../../../event/domain/entities/event-content.js";
import type { ThemeCopy } from "../../../event/domain/entities/event-origin.js";
import { sessionsFrom } from "../../../event/domain/entities/session-list.js";
import type { LocalizedText } from "../../../shared/domain/localized-text.js";
import { StartTimeMissingError } from "../errors/recurring-errors.js";
import type { RecurringSettings } from "../entities/recurring-settings.js";
import { beforeStart } from "./before-start.js";

export const NO_THEME: ThemeCopy<LocalizedText> = { themeId: null, posterUrl: null, text: null };

/** @throws {StartTimeMissingError} la nuit du passage à l'heure d'été, ces jours nommés. */
export function assertStartTimeExists(days: readonly string[], startTime: string): void {
  const missing = days.filter((day) => !startTimeExists(day, startTime));
  if (missing.length > 0) {
    throw new StartTimeMissingError(missing, startTime);
  }
}

export function startTimeExists(day: string, startTime: string): boolean {
  return localToInstant(day, startTime) !== null;
}

/**
 * **Ce qu'une date recopie** de son rendez-vous et de son thème, au jour donné.
 *
 * @throws {NonexistentLocalTimeError} l'heure n'existe pas cette nuit-là.
 */
export function dateContent(
  { settings, venueId }: { readonly settings: RecurringSettings; readonly venueId: string },
  date: {
    readonly day: string;
    readonly slug: string;
    readonly theme: ThemeCopy<LocalizedText>;
  },
  nextId: () => string,
): EventContent {
  const sessions = sessionsFrom([], [{ ...settings, day: date.day }], nextId);
  const startsAt = sessions[0]?.startsAt ?? null;
  const before = (minutes: number | null) =>
    minutes === null || startsAt === null ? null : beforeStart(startsAt, minutes);
  return {
    details: {
      title: settings.title,
      ...date.theme,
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
