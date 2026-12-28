import type { FolieEventEventListView, FolieEventEventRowView } from '@lfd/backoffice-contracts';
import { instantToLocal } from '@lfd/contracts';

import type { CardSession } from './card-session';
import { isOver } from './session-sale';
import { mondayOf, shiftedWeek, shortWeekLabel } from './week';

/** Les onglets, dans l'ordre où on en a besoin ; la clé est aussi celle de l'adresse. */
export const EVENT_TABS: readonly {
  readonly key: FolieEventEventListView;
  readonly label: string;
}[] = [
  { key: 'upcoming', label: 'À venir' },
  { key: 'draft', label: 'Brouillons' },
  { key: 'published', label: 'Publiés' },
  { key: 'paused', label: 'Suspendus' },
  { key: 'past', label: 'Terminés' },
  { key: 'cancelled', label: 'Annulés' },
  { key: 'archived', label: 'Archivés' },
];

/** L'onglet que l'adresse nomme ; le premier, si elle n'en nomme aucun de connu. */
export function tabOf(key: string | undefined): FolieEventEventListView {
  return EVENT_TABS.find((tab) => tab.key === key)?.key ?? 'upcoming';
}

type RowSession = FolieEventEventRowView['sessions'][number];

/** La séance qui range l'événement, comme au serveur : la prochaine, sinon la dernière. */
export function leadingSession<S extends Pick<RowSession, 'endsAt'>>(
  { sessions }: { readonly sessions: readonly S[] },
  now: number,
): S | null {
  return sessions.find((session) => !isOver(session, now)) ?? sessions.at(-1) ?? null;
}

export interface EventWeek {
  /** Le lundi ; `null` : les événements sans séance. */
  readonly monday: string | null;
  readonly title: string;
  /** « 21 – 27 décembre », quand le titre ne le dit pas. */
  readonly dates: string | null;
  readonly events: readonly FolieEventEventRowView[];
}

/** Les événements arrivent rangés : une semaine est une suite de voisins. */
export function weeksOf(
  events: readonly FolieEventEventRowView[],
  now: number,
): readonly EventWeek[] {
  const thisWeek = mondayOf(dayOf(new Date(now).toISOString()));
  const groups: { monday: string | null; events: FolieEventEventRowView[] }[] = [];
  for (const event of events) {
    const session = leadingSession(event, now);
    const monday = session === null ? null : mondayOf(dayOf(session.startsAt));
    const last = groups.at(-1);
    if (last !== undefined && last.monday === monday) {
      last.events.push(event);
    } else {
      groups.push({ monday, events: [event] });
    }
  }
  return groups.map((group) => ({ ...group, ...headingOf(group.monday, thisWeek) }));
}

function headingOf(monday: string | null, thisWeek: string): Pick<EventWeek, 'title' | 'dates'> {
  if (monday === null) {
    return { title: 'Sans date', dates: null };
  }
  const dates = shortWeekLabel(monday);
  switch (monday) {
    case thisWeek:
      return { title: 'Cette semaine', dates };
    case shiftedWeek(thisWeek, 1):
      return { title: 'La semaine prochaine', dates };
    case shiftedWeek(thisWeek, -1):
      return { title: 'La semaine dernière', dates };
    default:
      return { title: dates, dates: null };
  }
}

/** Toutes ses séances ensemble. */
export function seatsOf({ sessions }: FolieEventEventRowView): {
  readonly taken: number;
  readonly capacity: number;
} {
  return {
    taken: sessions.reduce((sum, { taken }) => sum + taken, 0),
    capacity: sessions.reduce((sum, { capacity }) => sum + capacity, 0),
  };
}

/** Ses espaces, plus précis que le lieu ; sinon le lieu. */
export function placeOf({ spaces, venue }: FolieEventEventRowView): string {
  return spaces.length > 0 ? spaces.join(', ') : (venue?.name ?? '');
}

/** La carte du téléphone montre la séance qui range l'événement ; `null` : il n'en a pas. */
export function cardOf(event: FolieEventEventRowView, now: number): CardSession | null {
  const session = leadingSession(event, now);
  if (session === null) {
    return null;
  }
  const { id: sessionId, startsAt, endsAt, capacity, taken } = session;
  return {
    sessionId,
    eventId: event.id,
    title: event.title.fr,
    posterUrl: event.posterUrl,
    status: event.status,
    day: dayOf(startsAt),
    startsAt,
    endsAt,
    venueName: event.venue?.name ?? null,
    spaces: event.spaces,
    soldOut: event.soldOut,
    sellsAfterStart: event.sellsAfterStart,
    capacity,
    taken,
  };
}

/** Le jour à Paris. */
export function dayOf(instant: string): string {
  return instantToLocal(new Date(instant)).day;
}
