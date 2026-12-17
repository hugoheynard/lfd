import { addDays, minutesOfDay } from "@lfd/contracts";

import { buildLocalized } from "../../../../../platform/i18n/localized-text.js";
import { assertQuotasWithin } from "../../../event/domain/entities/event-content.js";
import { assertSessionNumbers } from "../../../event/domain/entities/session-list.js";
import {
  sayTicketType,
  ticketTypesFrom,
  type TicketTypeInput,
} from "../../../event/domain/entities/ticket-type-list.js";
import { daysBetween } from "../../../event/domain/value-objects/paris-moment.js";
import {
  FOLIE_EVENT_LANGUAGES,
  type LocalizedInput,
  type LocalizedText,
} from "../../../shared/domain/localized-text.js";
import { InvalidRecurringSettingsError } from "../errors/recurring-errors.js";
import type { Cadence } from "../services/recurring-calendar.js";

/** Un tarif modèle : ses bornes de vente se comptent en minutes **avant le début**. */
export interface TicketTemplateInput extends Pick<
  TicketTypeInput,
  "name" | "priceCents" | "quota" | "maxPerOrder"
> {
  readonly salesOpenMinutesBefore: number | null;
  /** Négatif : la vente se poursuit après le début. */
  readonly salesCloseMinutesBefore: number | null;
}

export interface TicketTemplate extends Omit<TicketTemplateInput, "name"> {
  readonly id: string;
  readonly name: LocalizedText;
}

interface Timetable extends Cadence {
  readonly startTime: string;
  readonly durationMinutes: number;
  readonly doorsMinutesBefore: number;
  readonly capacity: number;
  /** Quand la page de chaque date devient visible ; `null` : dès sa publication. */
  readonly opensMinutesBefore: number | null;
}

export interface RecurringSettingsInput extends Timetable {
  readonly title: LocalizedInput;
  readonly ticketTypes: readonly TicketTemplateInput[];
}

export interface RecurringSettings extends Timetable {
  readonly title: LocalizedText;
  readonly ticketTypes: readonly TicketTemplate[];
}

const MAX_EVERY_WEEKS = 4;
const MAX_PERIOD_DAYS = 366;
const MINUTES_A_DAY = 24 * 60;
const MAX_MINUTES_BEFORE = MAX_PERIOD_DAYS * MINUTES_A_DAY;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/u;

/** @throws {InvalidRecurringSettingsError} un réglage impossible, nommé. */
export function checkedSettings(
  input: RecurringSettingsInput,
  nextId: () => string,
): RecurringSettings {
  assertPeriod(input);
  if (!TIME.test(input.startTime) || minutesOfDay(input.startTime) >= MINUTES_A_DAY) {
    throw new InvalidRecurringSettingsError("L'heure de début s'écrit HH:MM, par exemple 18:00.");
  }
  assertSessionNumbers(input, "Horaires");
  assertBefore(input.opensMinutesBefore, 0, "L'ouverture de la page");
  const ticketTypes = templatesFrom(input.ticketTypes, nextId);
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
    ticketTypes,
  };
}

/** « Plein tarif, 25,00 €, quota 300, 6 par commande, jusqu'à 60 min avant ». */
export function sayTemplate(template: TicketTemplate): string {
  const { salesOpenMinutesBefore: opens, salesCloseMinutesBefore: closes } = template;
  return [
    sayTicketType({ ...template, salesOpenAt: null, salesCloseAt: null }),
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
      `Un rendez-vous dure ${String(MAX_PERIOD_DAYS)} jours au plus : raccourcissez la période, puis créez-en un second pour la suite.`,
    );
  }
  if (!Number.isInteger(everyWeeks) || everyWeeks < 1 || everyWeeks > MAX_EVERY_WEEKS) {
    throw new InvalidRecurringSettingsError(
      `Un rendez-vous revient toutes les 1 à ${String(MAX_EVERY_WEEKS)} semaines.`,
    );
  }
}

function templatesFrom(
  inputs: readonly TicketTemplateInput[],
  nextId: () => string,
): readonly TicketTemplate[] {
  const types = ticketTypesFrom(
    [],
    inputs.map(({ name, priceCents, quota, maxPerOrder }) => ({
      name,
      priceCents,
      quota,
      maxPerOrder,
      salesOpenAt: null,
      salesCloseAt: null,
    })),
    nextId,
  );
  return types.map(({ id, name, priceCents, quota, maxPerOrder }, i) => {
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
    return { id, name, priceCents, quota, maxPerOrder, ...bounds };
  });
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
