import type {
  FolieEventPaymentSettings,
  FolieEventRecurringEventView,
  FolieEventRecurringPlan,
  FolieEventTicketTemplateInput,
} from '@lfd/backoffice-contracts';

import { centsOf, daysOf, eurosOf, hoursOf, minutesFromDays, minutesFromHours } from './amounts';
import { NEW_PAYMENT, type PaymentDraft, paymentDraftOf, paymentSettingsOf } from './payment-draft';
import { optionalCentsOf, optionalEurosText, optionalRateOf, optionalRateText } from './sale-draft';
import { EMPTY_TEXT, optionalTextOf, type TextDraft, textDraftOf, textInputOf } from './text-draft';

/** Un tarif modèle en saisie : ses bornes se comptent avant le début, en jours et en heures. */
export interface TemplateDraft {
  /** `null` : un tarif neuf. */
  readonly id: string | null;
  readonly name: TextDraft;
  readonly price: string;
  readonly quota: number | null;
  readonly maxPerOrder: number | null;
  readonly openDaysBefore: number | null;
  readonly closeHoursBefore: number | null;
  /** Sa TVA, en pourcentage ; vide : celle du rendez-vous. */
  readonly vatRate: string;
  readonly floor: string;
  readonly ceiling: string;
  readonly hidden: boolean;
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
  readonly minimumAge: number | null;
  readonly entryConditions: TextDraft;
  readonly needsSeatingPlan: boolean;
  readonly sellsAfterStart: boolean;
  readonly themeIds: readonly string[];
  readonly tickets: readonly TemplateDraft[];
  readonly payment: PaymentDraft;
}

export const NEW_TEMPLATE: TemplateDraft = {
  id: null,
  name: EMPTY_TEXT,
  price: '0',
  quota: null,
  maxPerOrder: 6,
  openDaysBefore: null,
  closeHoursBefore: null,
  vatRate: '',
  floor: '',
  ceiling: '',
  hidden: false,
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
  minimumAge: null,
  entryConditions: EMPTY_TEXT,
  needsSeatingPlan: false,
  sellsAfterStart: false,
  themeIds: [],
  tickets: [],
  payment: NEW_PAYMENT,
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
    minimumAge: view.minimumAge,
    entryConditions: textDraftOf(view.entryConditions),
    needsSeatingPlan: view.needsSeatingPlan,
    sellsAfterStart: view.sellsAfterStart,
    themeIds: view.rotation.map(({ id }) => id),
    tickets: view.ticketTypes.map((type) => ({
      id: type.id,
      name: textDraftOf(type.name),
      price: eurosOf(type.priceCents),
      quota: type.quota,
      maxPerOrder: type.maxPerOrder,
      openDaysBefore: daysOf(type.salesOpenMinutesBefore),
      closeHoursBefore: hoursOf(type.salesCloseMinutesBefore),
      vatRate: optionalRateText(type.vatRatePercent),
      floor: optionalEurosText(type.floorCents),
      ceiling: optionalEurosText(type.ceilingCents),
      hidden: type.hidden,
    })),
    payment: paymentDraftOf(view.payment),
  };
}

/**
 * Ce que l'API reçoit. `null` : il manque quelque chose. Les règles de fond sont
 * à elle. `saved` : l'encaissement enregistré ; `null` à la création.
 */
export function planOf(
  draft: RecurringDraft,
  saved: FolieEventPaymentSettings | null,
): FolieEventRecurringPlan | null {
  const { venueId, startsOn, endsOn, everyWeeks, startTime, capacity, themeIds } = draft;
  const durationMinutes = minutesFromHours(draft.hours);
  const payment = paymentSettingsOf(draft.payment, saved);
  const ticketTypes = draft.tickets.flatMap((ticket) => templateOf(ticket) ?? []);
  if (
    venueId === null ||
    durationMinutes === null ||
    capacity === null ||
    payment === null ||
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
    minimumAge: draft.minimumAge,
    entryConditions: optionalTextOf(draft.entryConditions),
    needsSeatingPlan: draft.needsSeatingPlan,
    sellsAfterStart: draft.sellsAfterStart,
    themeIds,
    ticketTypes,
    payment,
  };
}

function templateOf(draft: TemplateDraft): FolieEventTicketTemplateInput | null {
  const priceCents = centsOf(draft.price);
  const { id, name, quota, maxPerOrder, hidden } = draft;
  const vatRatePercent = optionalRateOf(draft.vatRate);
  const floorCents = optionalCentsOf(draft.floor);
  const ceilingCents = optionalCentsOf(draft.ceiling);
  return priceCents === null ||
    maxPerOrder === null ||
    name.fr.trim() === '' ||
    vatRatePercent === undefined ||
    floorCents === undefined ||
    ceilingCents === undefined
    ? null
    : {
        ...(id === null ? {} : { id }),
        name: textInputOf(name),
        priceCents,
        quota,
        maxPerOrder,
        salesOpenMinutesBefore: minutesFromDays(draft.openDaysBefore),
        salesCloseMinutesBefore: minutesFromHours(draft.closeHoursBefore),
        vatRatePercent,
        floorCents,
        ceilingCents,
        hidden,
      };
}
