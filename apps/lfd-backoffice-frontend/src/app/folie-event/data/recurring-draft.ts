import type {
  FolieEventDayRange,
  FolieEventPaymentSettings,
  FolieEventRecurringEventView,
  FolieEventRecurringPlan,
  FolieEventRecurringSlotInput,
  FolieEventTicketTemplateInput,
} from '@lfd/backoffice-contracts';

import { centsOf, daysOf, eurosOf, hoursOf, minutesFromDays, minutesFromHours } from './amounts';
import { hoursFrom, minutesOf, type Hours } from './end-time';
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

/** Un créneau en saisie : des jours de la semaine à une même heure. */
export interface SlotDraft extends Hours {
  /** `null` : un créneau neuf. */
  readonly id: string | null;
  /** Le titre de ses dates ; vide : celui de l'événement récurrent. L'affiche et le texte de même. */
  readonly title: TextDraft;
  readonly posterUrl: string | null;
  readonly text: TextDraft;
  readonly weekdays: readonly number[];
  readonly doors: number | null;
  readonly capacity: number | null;
  readonly themeIds: readonly string[];
}

/** Un rendez-vous en cours de saisie, dans les unités que l'équipe emploie. */
export interface RecurringDraft {
  readonly title: TextDraft;
  readonly posterUrl: string | null;
  readonly text: TextDraft;
  readonly venueId: string | null;
  /** Une au moins ; un jour vide n'est pas encore choisi. */
  readonly periods: readonly FolieEventDayRange[];
  /** Sans dernier jour, l'exception ne dure qu'un jour. */
  readonly exceptions: readonly FolieEventDayRange[];
  readonly everyWeeks: number;
  /** Un au moins. */
  readonly slots: readonly SlotDraft[];
  readonly pageDaysBefore: number | null;
  readonly minimumAge: number | null;
  readonly entryConditions: TextDraft;
  readonly needsSeatingPlan: boolean;
  readonly sellsAfterStart: boolean;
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

export const NEW_SLOT: SlotDraft = {
  id: null,
  title: EMPTY_TEXT,
  posterUrl: null,
  text: EMPTY_TEXT,
  weekdays: [],
  startTime: '18:00',
  endTime: '23:00',
  extraDays: 0,
  doors: 30,
  capacity: null,
  themeIds: [],
};

export const NEW_RECURRING: RecurringDraft = {
  title: EMPTY_TEXT,
  posterUrl: null,
  text: EMPTY_TEXT,
  venueId: null,
  periods: [{ startsOn: '', endsOn: '' }],
  exceptions: [],
  everyWeeks: 1,
  slots: [NEW_SLOT],
  pageDaysBefore: null,
  minimumAge: null,
  entryConditions: EMPTY_TEXT,
  needsSeatingPlan: false,
  sellsAfterStart: false,
  tickets: [],
  payment: NEW_PAYMENT,
};

export function recurringDraftOf(view: FolieEventRecurringEventView): RecurringDraft {
  return {
    title: textDraftOf(view.title),
    posterUrl: view.posterUrl,
    text: textDraftOf(view.text),
    venueId: view.venue.id,
    periods: view.periods,
    exceptions: view.exceptions.map(({ startsOn, endsOn }) => ({
      startsOn,
      endsOn: endsOn === startsOn ? '' : endsOn,
    })),
    everyWeeks: view.everyWeeks,
    slots: view.slots.map((slot) => ({
      id: slot.id,
      title: textDraftOf(slot.title),
      posterUrl: slot.posterUrl,
      text: textDraftOf(slot.text),
      weekdays: slot.weekdays,
      ...hoursFrom(slot.startTime, slot.durationMinutes, null),
      doors: slot.doorsMinutesBefore,
      capacity: slot.capacity,
      themeIds: slot.rotation.map(({ id }) => id),
    })),
    pageDaysBefore: daysOf(view.opensMinutesBefore),
    minimumAge: view.minimumAge,
    entryConditions: textDraftOf(view.entryConditions),
    needsSeatingPlan: view.needsSeatingPlan,
    sellsAfterStart: view.sellsAfterStart,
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

/** Les onglets du formulaire. */
export type RecurringPart = 'evenement' | 'creneaux' | 'billetterie';

/** Les onglets où il manque de quoi enregistrer : un bouton grisé ne dit pas où chercher. */
export function incompleteParts(
  draft: RecurringDraft,
  saved: FolieEventPaymentSettings | null,
): ReadonlySet<RecurringPart> {
  const { title, venueId, periods, exceptions, slots, tickets, payment } = draft;
  const parts: readonly (readonly [RecurringPart, boolean])[] = [
    ['evenement', title.fr.trim() === '' || venueId === null],
    [
      'creneaux',
      rangesOf(periods, exceptions) === null ||
        slots.length === 0 ||
        slots.some((s) => slotOf(s) === null),
    ],
    [
      'billetterie',
      tickets.some((ticket) => templateOf(ticket) === null) ||
        paymentSettingsOf(payment, saved) === null,
    ],
  ];
  return new Set(parts.flatMap(([part, missing]) => (missing ? [part] : [])));
}

/**
 * Ce que l'API reçoit. `null` : il manque quelque chose. Les règles de fond sont
 * à elle. `saved` : l'encaissement enregistré ; `null` à la création.
 */
export function planOf(
  draft: RecurringDraft,
  saved: FolieEventPaymentSettings | null,
): FolieEventRecurringPlan | null {
  const { venueId, everyWeeks } = draft;
  const ranges = rangesOf(draft.periods, draft.exceptions);
  const slots = draft.slots.flatMap((slot) => slotOf(slot) ?? []);
  const payment = paymentSettingsOf(draft.payment, saved);
  const ticketTypes = draft.tickets.flatMap((ticket) => templateOf(ticket) ?? []);
  if (
    venueId === null ||
    ranges === null ||
    slots.length === 0 ||
    slots.length < draft.slots.length ||
    payment === null ||
    ticketTypes.length < draft.tickets.length ||
    draft.title.fr.trim() === ''
  ) {
    return null;
  }
  return {
    title: textInputOf(draft.title),
    posterUrl: draft.posterUrl,
    text: optionalTextOf(draft.text),
    venueId,
    ...ranges,
    everyWeeks,
    slots,
    opensMinutesBefore: minutesFromDays(draft.pageDaysBefore),
    minimumAge: draft.minimumAge,
    entryConditions: optionalTextOf(draft.entryConditions),
    needsSeatingPlan: draft.needsSeatingPlan,
    sellsAfterStart: draft.sellsAfterStart,
    ticketTypes,
    payment,
  };
}

/** `null` : il manque un jour à une plage. */
function rangesOf(
  periods: readonly FolieEventDayRange[],
  exceptions: readonly FolieEventDayRange[],
): Pick<FolieEventRecurringPlan, 'periods' | 'exceptions'> | null {
  const missing =
    periods.length === 0 ||
    periods.some(({ startsOn, endsOn }) => startsOn === '' || endsOn === '') ||
    exceptions.some(({ startsOn }) => startsOn === '');
  return missing
    ? null
    : {
        periods,
        exceptions: exceptions.map(({ startsOn, endsOn }) => ({
          startsOn,
          endsOn: endsOn === '' ? startsOn : endsOn,
        })),
      };
}

function slotOf(draft: SlotDraft): FolieEventRecurringSlotInput | null {
  const { id, weekdays, startTime, capacity, themeIds } = draft;
  const durationMinutes = minutesOf(draft, null);
  return weekdays.length === 0 || startTime === '' || durationMinutes === null || capacity === null
    ? null
    : {
        ...(id === null ? {} : { id }),
        title: optionalTextOf(draft.title),
        posterUrl: draft.posterUrl,
        text: optionalTextOf(draft.text),
        weekdays,
        startTime,
        durationMinutes,
        doorsMinutesBefore: draft.doors ?? 0,
        capacity,
        themeIds,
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
