import { addDays, minutesOfDay } from "@lfd/contracts";

import { buildLocalized } from "../../../../../platform/i18n/localized-text.js";
import { assertQuotasWithin } from "../../../event/domain/entities/event-content.js";
import {
  checkedPayment,
  DEFAULT_PAYMENT,
  type PaymentSettings,
  type PaymentSettingsInput,
} from "../../../event/domain/entities/event-payment.js";
import { assertSessionNumbers } from "../../../event/domain/entities/session-list.js";
import {
  sayTicketType,
  ticketTypesFrom,
  type TicketType,
  type TicketTypeInput,
} from "../../../event/domain/entities/ticket-type-list.js";
import {
  checkedEntryRules,
  NO_ENTRY_RULES,
  type EntryRules,
  type EntryRulesInput,
} from "../../../event/domain/value-objects/entry-rules.js";
import {
  checkedLateSales,
  NO_LATE_SALES,
  type LateSales,
  type LateSalesInput,
} from "../../../event/domain/value-objects/late-sales.js";
import {
  checkedSeatingNeed,
  NO_SEATING_NEED,
  type SeatingNeed,
  type SeatingNeedInput,
} from "../../../event/domain/value-objects/seating-need.js";
import { daysBetween } from "../../../event/domain/value-objects/paris-moment.js";
import {
  FOLIE_EVENT_LANGUAGES,
  type LocalizedInput,
  type LocalizedText,
} from "../../../shared/domain/localized-text.js";
import { InvalidRecurringSettingsError, UnknownTemplateError } from "../errors/recurring-errors.js";
import type { Cadence } from "../services/recurring-calendar.js";

/**
 * Un tarif modèle : ses bornes de vente se comptent en minutes **avant le
 * début**. Taux, plancher, plafond et « caché » absents de l'envoi : ceux que
 * le tarif d'identifiant `id` avait. L'échelle de prix ne se recopie pas : ses dates
 * seraient celles d'une seule soirée.
 */
export interface TicketTemplateInput extends Pick<
  TicketTypeInput,
  | "name"
  | "priceCents"
  | "quota"
  | "maxPerOrder"
  | "vatRatePercent"
  | "floorCents"
  | "ceilingCents"
  | "hidden"
> {
  /** Le tarif modèle en place ; absent : un tarif neuf. */
  readonly id?: string | undefined;
  readonly salesOpenMinutesBefore: number | null;
  /** Négatif : la vente se poursuit après le début. */
  readonly salesCloseMinutesBefore: number | null;
}

export interface TicketTemplate extends Pick<
  TicketType,
  | "id"
  | "name"
  | "priceCents"
  | "quota"
  | "maxPerOrder"
  | "vatRate"
  | "floorCents"
  | "ceilingCents"
  | "hidden"
> {
  readonly salesOpenMinutesBefore: number | null;
  readonly salesCloseMinutesBefore: number | null;
}

interface Timetable extends Cadence {
  readonly startTime: string;
  readonly durationMinutes: number;
  readonly doorsMinutesBefore: number;
  readonly capacity: number;
  /** Quand la page de chaque date devient visible ; `null` : dès sa publication. */
  readonly opensMinutesBefore: number | null;
}

export interface RecurringSettingsInput
  extends Timetable, EntryRulesInput, SeatingNeedInput, LateSalesInput {
  readonly title: LocalizedInput;
  readonly ticketTypes: readonly TicketTemplateInput[];
  /** Absent : le rendez-vous garde les siens (`DEFAULT_PAYMENT` à sa déclaration). */
  readonly payment?: PaymentSettingsInput | undefined;
}

export interface RecurringSettings extends Timetable, EntryRules, SeatingNeed, LateSales {
  readonly title: LocalizedText;
  readonly ticketTypes: readonly TicketTemplate[];
  /** Ce que chaque date recopie de comment l'événement se paie. */
  readonly payment: PaymentSettings;
}

const MAX_EVERY_WEEKS = 4;
const MAX_PERIOD_DAYS = 366;
const MINUTES_A_DAY = 24 * 60;
const MAX_MINUTES_BEFORE = MAX_PERIOD_DAYS * MINUTES_A_DAY;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/u;

/**
 * `held` : les réglages en place, d'où viennent ceux que l'envoi ne dit pas.
 *
 * @throws {InvalidRecurringSettingsError} un réglage impossible, nommé.
 * @throws {UnknownTemplateError} un tarif que le rendez-vous n'a plus.
 */
export function checkedSettings(
  input: RecurringSettingsInput,
  nextId: () => string,
  held: RecurringSettings | null = null,
): RecurringSettings {
  assertPeriod(input);
  if (!TIME.test(input.startTime) || minutesOfDay(input.startTime) >= MINUTES_A_DAY) {
    throw new InvalidRecurringSettingsError("L'heure de début s'écrit HH:MM, par exemple 18:00.");
  }
  assertSessionNumbers(input, "Horaires");
  assertBefore(input.opensMinutesBefore, 0, "L'ouverture de la page");
  const ticketTypes = templatesFrom(input.ticketTypes, nextId, held?.ticketTypes ?? []);
  assertQuotasWithin(input.capacity, ticketTypes);
  const { startsOn, endsOn, everyWeeks, startTime, durationMinutes } = input;
  const { doorsMinutesBefore, capacity, opensMinutesBefore } = input;
  return {
    title: buildLocalized(FOLIE_EVENT_LANGUAGES, "titre", input.title),
    startsOn,
    endsOn,
    everyWeeks,
    startTime,
    durationMinutes,
    doorsMinutesBefore,
    capacity,
    opensMinutesBefore,
    ...checkedEntryRules(input, held ?? NO_ENTRY_RULES),
    ...checkedSeatingNeed(input, held ?? NO_SEATING_NEED),
    ...checkedLateSales(input, held ?? NO_LATE_SALES),
    ticketTypes,
    payment:
      input.payment === undefined
        ? (held?.payment ?? DEFAULT_PAYMENT)
        : checkedPayment(input.payment),
  };
}

/** « Plein tarif, 25,00 €, quota 300, 6 par commande, jusqu'à 60 min avant ». */
export function sayTemplate(template: TicketTemplate): string {
  const { salesOpenMinutesBefore: opens, salesCloseMinutesBefore: closes } = template;
  return [
    sayTicketType({ ...template, salesOpenAt: null, salesCloseAt: null, steps: [] }),
    ...(opens === null ? [] : [`vente dès ${String(opens)} min avant`]),
    ...(closes === null ? [] : [`jusqu'à ${String(closes)} min avant`]),
  ].join(", ");
}

/** Le 30 février n'existe pas, et le décaler en silence tromperait. */
export function isCalendarDay(day: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/u.test(day) && addDays(day, 0) === day;
}

function assertPeriod({ startsOn, endsOn, everyWeeks }: Cadence): void {
  if (!isCalendarDay(startsOn) || !isCalendarDay(endsOn) || endsOn < startsOn) {
    throw new InvalidRecurringSettingsError(
      "La période finit au plus tôt le jour où elle commence : vérifiez les deux dates.",
    );
  }
  if (daysBetween(startsOn, endsOn) >= MAX_PERIOD_DAYS) {
    throw new InvalidRecurringSettingsError(
      `Un événement récurrent dure ${String(MAX_PERIOD_DAYS)} jours au plus : raccourcissez la période, puis créez-en un second pour la suite.`,
    );
  }
  if (!Number.isInteger(everyWeeks) || everyWeeks < 1 || everyWeeks > MAX_EVERY_WEEKS) {
    throw new InvalidRecurringSettingsError(
      `Un événement récurrent revient toutes les 1 à ${String(MAX_EVERY_WEEKS)} semaines.`,
    );
  }
}

function templatesFrom(
  inputs: readonly TicketTemplateInput[],
  nextId: () => string,
  held: readonly TicketTemplate[],
): readonly TicketTemplate[] {
  const kept = keptTemplates(inputs, held);
  const types = ticketTypesFrom(
    [],
    inputs.map((input, i) => {
      const was = kept[i];
      return {
        name: input.name,
        priceCents: input.priceCents,
        quota: input.quota,
        maxPerOrder: input.maxPerOrder,
        salesOpenAt: null,
        salesCloseAt: null,
        vatRatePercent: input.vatRatePercent ?? keep(input, was, "vatRatePercent"),
        floorCents: input.floorCents ?? keep(input, was, "floorCents"),
        ceilingCents: input.ceilingCents ?? keep(input, was, "ceilingCents"),
        hidden: input.hidden ?? was?.hidden ?? false,
      };
    }),
    nextId,
  );
  return types.map((type, i) => {
    const { name, priceCents, quota, maxPerOrder } = type;
    const id = kept[i]?.id ?? type.id;
    const { vatRate, floorCents, ceilingCents, hidden } = type;
    const salesOpenMinutesBefore = inputs[i]?.salesOpenMinutesBefore ?? null;
    const salesCloseMinutesBefore = inputs[i]?.salesCloseMinutesBefore ?? null;
    const of = `Tarif « ${name.fr} » : `;
    assertBefore(salesOpenMinutesBefore, 0, `${of}l'ouverture de la vente`);
    assertBefore(salesCloseMinutesBefore, -MINUTES_A_DAY, `${of}la fermeture de la vente`);
    if (
      salesOpenMinutesBefore !== null &&
      salesCloseMinutesBefore !== null &&
      salesOpenMinutesBefore <= salesCloseMinutesBefore
    ) {
      throw new InvalidRecurringSettingsError(`${of}la vente doit fermer après son ouverture.`);
    }
    const bounds = { salesOpenMinutesBefore, salesCloseMinutesBefore };
    const pricing = { vatRate, floorCents, ceilingCents, hidden };
    return { id, name, priceCents, quota, maxPerOrder, ...bounds, ...pricing };
  });
}

/** Le tarif en place de chaque ligne envoyée ; `undefined` : un tarif neuf. */
function keptTemplates(
  inputs: readonly TicketTemplateInput[],
  held: readonly TicketTemplate[],
): readonly (TicketTemplate | undefined)[] {
  const left = new Map(held.map((template) => [template.id, template]));
  return inputs.map(({ id }) => {
    const template = id === undefined ? undefined : left.get(id);
    if (id !== undefined && !left.delete(id)) {
      throw new UnknownTemplateError();
    }
    return template;
  });
}

type Kept = "vatRatePercent" | "floorCents" | "ceilingCents";

/** Ce que le tarif en place disait, quand l'envoi ne dit rien ; `null` : posé vide. */
function keep(
  input: TicketTemplateInput,
  was: TicketTemplate | undefined,
  key: Kept,
): number | null {
  if (input[key] === null || was === undefined) {
    return null;
  }
  return key === "vatRatePercent" ? (was.vatRate?.percent ?? null) : was[key];
}

function assertBefore(minutes: number | null, min: number, what: string): void {
  if (
    minutes !== null &&
    (!Number.isInteger(minutes) || minutes < min || minutes > MAX_MINUTES_BEFORE)
  ) {
    throw new InvalidRecurringSettingsError(
      `${what} se compte en minutes entières avant le début, un an au plus.`,
    );
  }
}
