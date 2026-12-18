import type {
  FolieEventRecurringEventView,
  FolieEventRecurringPlan,
  FolieEventTicketTemplateInput,
} from '@lfd/backoffice-contracts';

import { centsOf, daysOf, eurosOf, hoursOf, minutesFromDays, minutesFromHours } from './amounts';
import { EMPTY_TEXT, type TextDraft, textDraftOf, textInputOf } from './text-draft';

/** Un tarif modèle en saisie : ses bornes se comptent avant le début, en jours et en heures. */
export interface TemplateDraft {
  readonly name: TextDraft;
  readonly price: string;
  readonly quota: number | null;
  readonly maxPerOrder: number | null;
  readonly openDaysBefore: number | null;
  readonly closeHoursBefore: number | null;
}

/** Un rendez-vous en cours de saisie, dans les unités que l'équipe emploie. */
export interface RecurringDraft {
  readonly title: TextDraft;
  readonly venueId: string | null;
  readonly startsOn: string;
  readonly endsOn: string;
  readonly everyWeeks: number;
  readonly startTime: string;
  readonly hours: number | null;
  readonly doors: number | null;
  readonly capacity: number | null;
  readonly pageDaysBefore: number | null;
  readonly themeIds: readonly string[];
  readonly tickets: readonly TemplateDraft[];
}

export const NEW_TEMPLATE: TemplateDraft = {
  name: EMPTY_TEXT,
  price: '0',
  quota: null,
  maxPerOrder: 6,
  openDaysBefore: null,
  closeHoursBefore: null,
};

export const NEW_RECURRING: RecurringDraft = {
  title: EMPTY_TEXT,
  venueId: null,
  startsOn: '',
  endsOn: '',
  everyWeeks: 1,
  startTime: '18:00',
  hours: 5,
  doors: 30,
  capacity: null,
  pageDaysBefore: null,
  themeIds: [],
  tickets: [],
};

export function recurringDraftOf(view: FolieEventRecurringEventView): RecurringDraft {
  return {
    title: textDraftOf(view.title),
    venueId: view.venue.id,
    startsOn: view.startsOn,
    endsOn: view.endsOn,
    everyWeeks: view.everyWeeks,
    startTime: view.startTime,
    hours: hoursOf(view.durationMinutes),
    doors: view.doorsMinutesBefore,
    capacity: view.capacity,
    pageDaysBefore: daysOf(view.opensMinutesBefore),
    themeIds: view.rotation.map(({ id }) => id),
    tickets: view.ticketTypes.map((type) => ({
      name: textDraftOf(type.name),
      price: eurosOf(type.priceCents),
      quota: type.quota,
      maxPerOrder: type.maxPerOrder,
      openDaysBefore: daysOf(type.salesOpenMinutesBefore),
      closeHoursBefore: hoursOf(type.salesCloseMinutesBefore),
    })),
  };
}

/** Ce que l'API reçoit. `null` : il manque quelque chose. Les règles de fond sont à elle. */
export function planOf(draft: RecurringDraft): FolieEventRecurringPlan | null {
  const { venueId, startsOn, endsOn, everyWeeks, startTime, capacity, themeIds } = draft;
  const durationMinutes = minutesFromHours(draft.hours);
  const ticketTypes = draft.tickets.flatMap((ticket) => templateOf(ticket) ?? []);
  if (
    venueId === null ||
    durationMinutes === null ||
    capacity === null ||
    ticketTypes.length < draft.tickets.length ||
    [draft.title.fr.trim(), startsOn, endsOn, startTime].includes('')
  ) {
    return null;
  }
  return {
    title: textInputOf(draft.title),
    venueId,
    startsOn,
    endsOn,
    everyWeeks,
    startTime,
    durationMinutes,
    doorsMinutesBefore: draft.doors ?? 0,
    capacity,
    opensMinutesBefore: minutesFromDays(draft.pageDaysBefore),
    themeIds,
    ticketTypes,
  };
}

function templateOf(draft: TemplateDraft): FolieEventTicketTemplateInput | null {
  const priceCents = centsOf(draft.price);
  const { name, quota, maxPerOrder } = draft;
  return priceCents === null || maxPerOrder === null || name.fr.trim() === ''
    ? null
    : {
        name: textInputOf(name),
        priceCents,
        quota,
        maxPerOrder,
        salesOpenMinutesBefore: minutesFromDays(draft.openDaysBefore),
        salesCloseMinutesBefore: minutesFromHours(draft.closeHoursBefore),
      };
}
