import type { FolieEventDashboardView, FolieEventWeekSessionView } from '@lfd/backoffice-contracts';
import { instantToLocal } from '@lfd/contracts';

import { weekdayLabel } from './labels';
import { dayAndMonth } from './week';

const MINUTE_MS = 60_000;
const HOUR_MINUTES = 60;
const DAY_HOURS = 24;
/** À partir de cette heure, « aujourd'hui » se dit « ce soir ». */
const EVENING_HOUR = 17;
/** Trois fois moins de places que la plus grande : une ligne suffit à la montrer. */
const SMALL_RATIO = 3;

const isOpen = ({ status }: FolieEventWeekSessionView): boolean =>
  status === 'published' || status === 'paused';

/**
 * **La soirée qu'on met en grand**, parmi celles qui restent à vivre dans la semaine : celle
 * que l'équipe a mise en avant, la plus proche s'il y en a plusieurs ; sinon la soirée du
 * jour, un petit cours n'en étant pas une ; sinon la plus grande, la plus proche à égalité.
 * Une semaine finie se juge sur toutes ses soirées. `null` : rien d'ouvert.
 */
export function headlinerOf(
  { sessions, today }: FolieEventDashboardView,
  now: number,
): FolieEventWeekSessionView | null {
  const open = sessions.filter(isOpen);
  const coming = open.filter(({ endsAt }) => Date.parse(endsAt) > now);
  const pool = coming.length > 0 ? coming : open;
  const small = smallSessions(open);
  const tonight = pool.filter(
    ({ day, sessionId }) => day === today && coming.length > 0 && !small.has(sessionId),
  );
  return pool.find(({ featured }) => featured) ?? largestOf(tonight) ?? largestOf(pool);
}

/** La première des plus grandes. */
function largestOf(
  sessions: readonly FolieEventWeekSessionView[],
): FolieEventWeekSessionView | null {
  return sessions.reduce<FolieEventWeekSessionView | null>(
    (held, one) => (held === null || one.capacity > held.capacity ? one : held),
    null,
  );
}

/** Les petites séances d'une semaine, face à sa plus grande soirée. */
export function smallSessions(sessions: readonly FolieEventWeekSessionView[]): ReadonlySet<string> {
  const largest = Math.max(0, ...sessions.map(({ capacity }) => capacity));
  return new Set(
    sessions
      .filter(({ capacity }) => capacity * SMALL_RATIO <= largest)
      .map(({ sessionId }) => sessionId),
  );
}

/** « Ce soir, 21:00 », « Aujourd’hui, 09:30 », « Dimanche 27 décembre, 19:30 ». */
export function whenLabel(
  { day, startsAt }: Pick<FolieEventWeekSessionView, 'day' | 'startsAt'>,
  today: string,
): string {
  const { time } = instantToLocal(new Date(startsAt));
  if (day === today) {
    return `${Number(time.slice(0, 2)) >= EVENING_HOUR ? 'Ce soir' : 'Aujourd’hui'}, ${time}`;
  }
  const weekday = weekdayLabel(day);
  return `${weekday.charAt(0).toUpperCase()}${weekday.slice(1)} ${dayAndMonth(day)}, ${time}`;
}

/** « Dans 3 jours », « Dans 11 h 20 », « Dans 12 min », « En cours », « Terminée ». */
export function countdownLabel(
  { startsAt, endsAt }: Pick<FolieEventWeekSessionView, 'startsAt' | 'endsAt'>,
  now: number,
): string {
  if (now >= Date.parse(endsAt)) {
    return 'Terminée';
  }
  const minutes = Math.ceil((Date.parse(startsAt) - now) / MINUTE_MS);
  if (minutes <= 0) {
    return 'En cours';
  }
  const hours = Math.floor(minutes / HOUR_MINUTES);
  if (hours >= 2 * DAY_HOURS) {
    return `Dans ${Math.floor(hours / DAY_HOURS)} jours`;
  }
  const rest = minutes % HOUR_MINUTES;
  return hours === 0
    ? `Dans ${minutes} min`
    : `Dans ${hours} h${rest === 0 ? '' : ` ${String(rest).padStart(2, '0')}`}`;
}
