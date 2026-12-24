import { assertSelectable, type Choice } from "../../../event/domain/entities/event-choices.js";
import { samePayment, sayPayment } from "../../../event/domain/entities/event-payment.js";
import { sameText, type LocalizedText } from "../../../shared/domain/localized-text.js";
import { InvalidRecurringSettingsError } from "../errors/recurring-errors.js";
import { sayRange } from "./recurring-periods.js";
import {
  checkedSettings,
  sayTemplate,
  type RecurringSettings,
  type RecurringSettingsInput,
} from "./recurring-settings.js";
import { copiesTheSame, saySlot, type RecurringSlot } from "./recurring-slots.js";

export interface RecurringPlan {
  readonly settings: RecurringSettings;
  readonly venueId: string;
}

export interface RecurringChoices {
  readonly venue: Choice;
  /** Les thèmes de chaque créneau envoyé, dans le même ordre. */
  readonly rotations: readonly (readonly Choice[])[];
}

type Change<T> = { readonly from: T; readonly to: T };
type Plain = Pick<
  RecurringSettings,
  | "everyWeeks"
  | "opensMinutesBefore"
  | "minimumAge"
  | "posterUrl"
  | "needsSeatingPlan"
  | "sellsAfterStart"
>;

/** Ce qui a changé. Les périodes, les créneaux et les tarifs se disent en mots, le lieu et les thèmes par identifiant. */
export type PlanChanges = { readonly [K in keyof Plain]?: Change<Plain[K]> } & {
  readonly title?: Change<LocalizedText>;
  readonly text?: Change<LocalizedText | null>;
  readonly entryConditions?: Change<LocalizedText | null>;
  readonly venueId?: Change<string>;
  readonly periods?: Change<readonly string[]>;
  readonly exceptions?: Change<readonly string[]>;
  readonly slots?: Change<readonly string[]>;
  /** Les textes propres aux créneaux. */
  readonly slotTexts?: Change<readonly string[]>;
  /** Les thèmes de tous les créneaux, à la suite. */
  readonly rotation?: Change<readonly string[]>;
  readonly ticketTypes?: Change<readonly string[]>;
  readonly payment?: Change<string>;
};

const MAX_ROTATION = 60;
/**
 * Ils disent QUELS jours, et quel thème ; le reste dit ce que chaque date recopie. Un
 * créneau ne parle que de ses dates : `slotsRecopied` dit lesquels.
 */
const CALENDAR_ONLY: ReadonlySet<string> = new Set<keyof PlanChanges>([
  "periods",
  "exceptions",
  "everyWeeks",
  "slots",
  "slotTexts",
  "rotation",
]);

/**
 * Un lieu ou un thème archivé reste permis à qui l'avait déjà ; une autre
 * société, jamais.
 */
export function checkedPlan(
  legalEntityId: string,
  input: RecurringSettingsInput,
  { venue, rotations }: RecurringChoices,
  held: RecurringPlan | null,
  nextId: () => string,
): RecurringPlan {
  if (rotations.some((rotation) => rotation.length > MAX_ROTATION)) {
    throw new InvalidRecurringSettingsError(
      `Une rotation compte ${String(MAX_ROTATION)} thèmes au plus.`,
    );
  }
  const heldVenue = { venueId: held?.venueId ?? null, themeId: null };
  assertSelectable(legalEntityId, { venue, theme: null }, heldVenue);
  const heldThemes = new Set(held?.settings.slots.flatMap(({ rotation }) => rotation));
  for (const theme of rotations.flat()) {
    const themeId = heldThemes.has(theme.id) ? theme.id : null;
    assertSelectable(legalEntityId, { venue: null, theme }, { venueId: null, themeId });
  }
  return {
    settings: checkedSettings(
      input,
      rotations.map((rotation) => rotation.map(({ id }) => id)),
      nextId,
      held?.settings ?? null,
    ),
    venueId: venue.id,
  };
}

/** `null` : les deux disent la même chose. */
export function planChanges(from: RecurringPlan, to: RecurringPlan): PlanChanges | null {
  const [a, b] = [from.settings, to.settings];
  const templates = [a.ticketTypes.map(sayTemplate), b.ticketTypes.map(sayTemplate)] as const;
  const changes: PlanChanges = {
    ...(sameText(a.title, b.title) ? {} : { title: { from: a.title, to: b.title } }),
    ...rangesChange("periods", a, b),
    ...rangesChange("exceptions", a, b),
    ...plainChange("everyWeeks", a, b),
    ...plainChange("opensMinutesBefore", a, b),
    ...plainChange("minimumAge", a, b),
    ...plainChange("posterUrl", a, b),
    ...(sameText(a.text, b.text) ? {} : { text: { from: a.text, to: b.text } }),
    ...plainChange("needsSeatingPlan", a, b),
    ...plainChange("sellsAfterStart", a, b),
    ...(sameText(a.entryConditions, b.entryConditions)
      ? {}
      : { entryConditions: { from: a.entryConditions, to: b.entryConditions } }),
    ...(from.venueId === to.venueId ? {} : { venueId: { from: from.venueId, to: to.venueId } }),
    ...slotChanges(a.slots, b.slots),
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

/** Les créneaux que leurs dates recopient autrement : heure, durée, portes ou places. */
export function slotsRecopied(
  from: readonly RecurringSlot[],
  to: readonly RecurringSlot[],
): ReadonlySet<string> {
  const held = new Map(from.map((slot) => [slot.id, slot]));
  return new Set(
    to.flatMap((slot) => {
      const was = held.get(slot.id);
      return was === undefined || copiesTheSame(was, slot) ? [] : [slot.id];
    }),
  );
}

function rangesChange(
  key: "periods" | "exceptions",
  from: RecurringSettings,
  to: RecurringSettings,
): Pick<PlanChanges, "periods" | "exceptions"> {
  const said = [from[key].map(sayRange), to[key].map(sayRange)] as const;
  return sameList(...said) ? {} : { [key]: { from: said[0], to: said[1] } };
}

function slotChanges(
  from: readonly RecurringSlot[],
  to: readonly RecurringSlot[],
): Pick<PlanChanges, "slots" | "slotTexts" | "rotation"> {
  const ids = [from.map(({ id }) => id), to.map(({ id }) => id)] as const;
  const said = [from.map(saySlot), to.map(saySlot)] as const;
  const looks = [from.map(sayLook), to.map(sayLook)] as const;
  const texts = (slots: readonly RecurringSlot[]) => slots.flatMap(({ text }) => text?.fr ?? []);
  const sameThemes =
    sameList(...ids) && from.every((slot, i) => sameList(slot.rotation, to[i]?.rotation ?? []));
  const themes = (slots: readonly RecurringSlot[]) => slots.flatMap(({ rotation }) => rotation);
  return {
    // Un créneau refait à l'identique est un autre créneau : ses dates ne le suivent pas.
    ...(sameList(...ids) && sameList(...said) && sameList(...looks)
      ? {}
      : { slots: { from: said[0], to: said[1] } }),
    ...(sameList(texts(from), texts(to))
      ? {}
      : { slotTexts: { from: texts(from), to: texts(to) } }),
    ...(sameThemes || sameList(themes(from), themes(to))
      ? {}
      : { rotation: { from: themes(from), to: themes(to) } }),
  };
}

/** Tout ce que le public voit d'un créneau, sa traduction comprise : pour comparer, pas pour lire. */
function sayLook({ title, posterUrl, text }: RecurringSlot): string {
  return JSON.stringify([title?.fr, title?.en, posterUrl, text?.fr, text?.en]);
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
