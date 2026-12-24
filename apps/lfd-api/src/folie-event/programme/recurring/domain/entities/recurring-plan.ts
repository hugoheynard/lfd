import { assertSelectable, type Choice } from "../../../event/domain/entities/event-choices.js";
import { samePayment, sayPayment } from "../../../event/domain/entities/event-payment.js";
import { sameText, type LocalizedText } from "../../../shared/domain/localized-text.js";
import { InvalidRecurringSettingsError } from "../errors/recurring-errors.js";
import {
  checkedSettings,
  sayTemplate,
  type RecurringSettings,
  type RecurringSettingsInput,
} from "./recurring-settings.js";

export interface RecurringPlan {
  readonly settings: RecurringSettings;
  readonly venueId: string;
  readonly rotation: readonly string[];
}

export interface RecurringChoices {
  readonly venue: Choice;
  readonly rotation: readonly Choice[];
}

type Change<T> = { readonly from: T; readonly to: T };
type Plain = Pick<
  RecurringSettings,
  | "startsOn"
  | "endsOn"
  | "everyWeeks"
  | "startTime"
  | "durationMinutes"
  | "doorsMinutesBefore"
  | "capacity"
  | "opensMinutesBefore"
  | "minimumAge"
  | "needsSeatingPlan"
  | "sellsAfterStart"
>;

/** Ce qui a changé. Les tarifs se disent en mots, le lieu et les thèmes par identifiant. */
export type PlanChanges = { readonly [K in keyof Plain]?: Change<Plain[K]> } & {
  readonly title?: Change<LocalizedText>;
  readonly entryConditions?: Change<LocalizedText | null>;
  readonly venueId?: Change<string>;
  readonly rotation?: Change<readonly string[]>;
  readonly ticketTypes?: Change<readonly string[]>;
  readonly payment?: Change<string>;
};

const MAX_ROTATION = 60;
/** Ils disent QUELS jours, et quel thème ; le reste dit ce que chaque date recopie. */
const CALENDAR_ONLY: ReadonlySet<string> = new Set<keyof PlanChanges>([
  "startsOn",
  "endsOn",
  "everyWeeks",
  "rotation",
]);

/**
 * Un lieu ou un thème archivé reste permis à qui l'avait déjà ; une autre
 * société, jamais.
 */
export function checkedPlan(
  legalEntityId: string,
  input: RecurringSettingsInput,
  { venue, rotation }: RecurringChoices,
  held: RecurringPlan | null,
  nextId: () => string,
): RecurringPlan {
  if (rotation.length > MAX_ROTATION) {
    throw new InvalidRecurringSettingsError(
      `Une rotation compte ${String(MAX_ROTATION)} thèmes au plus.`,
    );
  }
  const heldVenue = { venueId: held?.venueId ?? null, themeId: null };
  assertSelectable(legalEntityId, { venue, theme: null }, heldVenue);
  for (const theme of rotation) {
    const themeId = held?.rotation.includes(theme.id) === true ? theme.id : null;
    assertSelectable(legalEntityId, { venue: null, theme }, { venueId: null, themeId });
  }
  return {
    settings: checkedSettings(input, nextId, held?.settings ?? null),
    venueId: venue.id,
    rotation: rotation.map(({ id }) => id),
  };
}

/** `null` : les deux disent la même chose. */
export function planChanges(from: RecurringPlan, to: RecurringPlan): PlanChanges | null {
  const [a, b] = [from.settings, to.settings];
  const templates = [a.ticketTypes.map(sayTemplate), b.ticketTypes.map(sayTemplate)] as const;
  const changes: PlanChanges = {
    ...(sameText(a.title, b.title) ? {} : { title: { from: a.title, to: b.title } }),
    ...plainChange("startsOn", a, b),
    ...plainChange("endsOn", a, b),
    ...plainChange("everyWeeks", a, b),
    ...plainChange("startTime", a, b),
    ...plainChange("durationMinutes", a, b),
    ...plainChange("doorsMinutesBefore", a, b),
    ...plainChange("capacity", a, b),
    ...plainChange("opensMinutesBefore", a, b),
    ...plainChange("minimumAge", a, b),
    ...plainChange("needsSeatingPlan", a, b),
    ...plainChange("sellsAfterStart", a, b),
    ...(sameText(a.entryConditions, b.entryConditions)
      ? {}
      : { entryConditions: { from: a.entryConditions, to: b.entryConditions } }),
    ...(from.venueId === to.venueId ? {} : { venueId: { from: from.venueId, to: to.venueId } }),
    ...(sameList(from.rotation, to.rotation)
      ? {}
      : { rotation: { from: from.rotation, to: to.rotation } }),
    ...(sameList(...templates) ? {} : { ticketTypes: { from: templates[0], to: templates[1] } }),
    ...(samePayment(a.payment, b.payment)
      ? {}
      : { payment: { from: sayPayment(a.payment), to: sayPayment(b.payment) } }),
  };
  return Object.keys(changes).length === 0 ? null : changes;
}

/** Le changement touche-t-il ce que **toutes** les dates recopient ? */
export function touchesEveryDate(changes: PlanChanges): boolean {
  return Object.keys(changes).some((key) => !CALENDAR_ONLY.has(key));
}

function plainChange<K extends keyof Plain>(
  key: K,
  from: Plain,
  to: Plain,
): { readonly [P in K]?: Change<Plain[P]> } {
  const change: { [P in K]?: Change<Plain[P]> } = {};
  if (from[key] !== to[key]) {
    change[key] = { from: from[key], to: to[key] };
  }
  return change;
}

function sameList(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((value, i) => value === b[i]);
}
