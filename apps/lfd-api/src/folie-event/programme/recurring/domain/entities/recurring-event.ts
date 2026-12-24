import { assertSelectable, type Choice } from "../../../event/domain/entities/event-choices.js";
import { assertSeenVersion } from "../../../shared/domain/seen-version.js";
import {
  DayAlreadyPlannedError,
  DayNotPlannedError,
  DayOutOfPeriodError,
  DayPassedError,
  SlotsCollideError,
  TooManyDaysError,
  UnknownSlotError,
} from "../errors/recurring-errors.js";
import {
  awaitsPreparation,
  occurrenceKey,
  plannedDays,
  type DayMark,
  type Occurrence,
  type PlannedDay,
} from "../services/recurring-calendar.js";
import { holdsDay, isCalendarDay, sayRange } from "./recurring-periods.js";
import {
  checkedPlan,
  planChanges,
  type PlanChanges,
  type RecurringChoices,
  type RecurringPlan,
} from "./recurring-plan.js";
import { type RecurringSettings, type RecurringSettingsInput } from "./recurring-settings.js";
import type { RecurringSlot } from "./recurring-slots.js";

export interface RecurringEventIdentity {
  readonly id: string;
  readonly legalEntityId: string;
}

export interface RecurringEventSnapshot extends RecurringEventIdentity, RecurringSettings {
  readonly venueId: string;
  /** Ceux d'un créneau retiré compris : ses dates peuvent encore les citer. */
  readonly marks: readonly DayMark[];
  readonly version: number;
}

/** Un geste sur un jour : le calendrier que la personne voyait, et aujourd'hui. */
export interface SeenCalendar {
  readonly today: string;
  readonly version: number;
}

/** Six cours par semaine, toute l'année. */
const MAX_DAYS = 320;

/**
 * **Un rendez-vous** : ses créneaux, les réglages que chaque date recopie, et les
 * jours sautés, ajoutés ou au thème choisi, créneau par créneau. D'une seule société et pour toujours.
 *
 * Il ne tient pas ses dates : chacune est un événement complet. Son verrou, lui,
 * les protège : on le charge toujours **avant** elles.
 */
export class RecurringEvent {
  private constructor(
    private readonly identity: RecurringEventIdentity,
    private plan: RecurringPlan,
    private marks: ReadonlyMap<string, DayMark>,
    private currentVersion: number,
  ) {}

  static declare(
    identity: RecurringEventIdentity,
    input: RecurringSettingsInput,
    choices: RecurringChoices,
    nextId: () => string,
  ): RecurringEvent {
    const plan = checkedPlan(identity.legalEntityId, input, choices, null, nextId);
    assertFits(plan, []);
    return new RecurringEvent(identity, plan, new Map(), 1);
  }

  static rehydrate(row: RecurringEventSnapshot): RecurringEvent {
    const { id, legalEntityId, venueId, marks, version, ...settings } = row;
    const byOccurrence = new Map(marks.map((mark) => [occurrenceKey(mark), mark]));
    return new RecurringEvent({ id, legalEntityId }, { settings, venueId }, byOccurrence, version);
  }

  get id(): string {
    return this.identity.id;
  }

  get legalEntityId(): string {
    return this.identity.legalEntityId;
  }

  get title(): string {
    return this.settings.title.fr;
  }

  get settings(): RecurringSettings {
    return this.plan.settings;
  }

  get venueId(): string {
    return this.plan.venueId;
  }

  /**
   * Remplace les réglages, le lieu et la rotation. `null` : ils disaient déjà
   * cela. Les jours notés restent : sauté, un jour le reste s'il revient.
   *
   * Ne touche aucune date ; `effectsOnDates` dit ce que chacune devient.
   */
  change(
    input: RecurringSettingsInput,
    choices: RecurringChoices,
    nextId: () => string,
    seenVersion: number,
  ): PlanChanges | null {
    const before = this.plan;
    const next = checkedPlan(this.legalEntityId, input, choices, before, nextId);
    const changes = planChanges(before, next);
    if (changes === null) {
      return null;
    }
    this.assertSeen(seenVersion);
    assertFits(next, [...this.marks.values()]);
    this.plan = next;
    this.currentVersion += 1;
    return changes;
  }

  /** Le créneau ; `null` : retiré, ou d'un autre. */
  slot(id: string): RecurringSlot | null {
    return this.settings.slots.find((slot) => slot.id === id) ?? null;
  }

  knows(at: Occurrence): boolean {
    return this.find(at) !== undefined;
  }

  calendar(): readonly PlannedDay[] {
    return plannedDays(this.settings, this.settings.slots, [...this.marks.values()]);
  }

  /** @throws {DayNotPlannedError} ce jour n'est pas au calendrier. */
  planned(at: Occurrence): PlannedDay {
    const found = this.find(at);
    if (found === undefined) {
      throw new DayNotPlannedError(at.day);
    }
    return found;
  }

  /** `false` : déjà sauté. */
  skip(at: Occurrence, seen: SeenCalendar): boolean {
    return this.setSkipped(at, true, seen);
  }

  /** `false` : il n'était pas sauté. */
  resume(at: Occurrence, seen: SeenCalendar): boolean {
    return this.setSkipped(at, false, seen);
  }

  /**
   * Ajoute un jour hors cadence, dans une période et hors de ses exceptions. `false` : déjà ajouté.
   *
   * @throws {DayAlreadyPlannedError} la cadence le prévoit, ou il a été sauté.
   */
  add(at: Occurrence, seen: SeenCalendar): boolean {
    const { day, slotId } = at;
    const slot = this.slot(slotId);
    if (slot === null) {
      throw new UnknownSlotError();
    }
    const calendar = this.calendar();
    const planned = calendar.find((known) => occurrenceKey(known) === occurrenceKey(at));
    if (planned !== undefined) {
      if (planned.added && !planned.skipped) {
        return false;
      }
      throw new DayAlreadyPlannedError(day, planned.skipped);
    }
    // Un autre créneau le tient déjà, à la même heure : ce serait deux fois le même cours.
    const twin = calendar.find((known) => known.day === day && known.startTime === slot.startTime);
    if (twin !== undefined) {
      throw new DayAlreadyPlannedError(day, twin.skipped);
    }
    this.assertChangeable(day, seen);
    if (!isCalendarDay(day) || !holdsDay(this.settings, day)) {
      throw new DayOutOfPeriodError(day, this.settings.periods.map(sayRange));
    }
    if (calendar.length >= MAX_DAYS) {
      throw new TooManyDaysError(MAX_DAYS);
    }
    this.mark(at, { added: true });
    return true;
  }

  /** Choisit le thème d'un jour ; `null` : il reprend celui de la rotation. `false` : c'était déjà le cas. */
  imposeTheme(at: Occurrence, theme: Choice | null, seen: SeenCalendar): boolean {
    const { themeId, themeImposed } = this.planned(at);
    const held = themeImposed ? themeId : null;
    if (held === (theme?.id ?? null)) {
      return false;
    }
    this.assertChangeable(at.day, seen);
    assertSelectable(this.legalEntityId, { venue: null, theme }, { venueId: null, themeId });
    this.mark(at, { themeId: theme?.id ?? null });
    return true;
  }

  /**
   * Les jours à créer : à venir, ni sautés ni déjà pourvus (`prepared`, des clés d'occurrence). Vide, il n'y a rien
   * à faire, même pour un envoi rejoué.
   *
   * @throws {StaleVersionError} le calendrier a changé depuis.
   */
  daysToPrepare(prepared: ReadonlySet<string>, seen: SeenCalendar): readonly PlannedDay[] {
    const days = this.calendar().filter((day) => awaitsPreparation(day, prepared, seen.today));
    if (days.length > 0) {
      this.assertSeen(seen.version);
    }
    return days;
  }

  /**
   * @throws {StaleVersionError} le calendrier a changé depuis.
   * @throws {DayPassedError} ce jour n'est plus à venir.
   */
  assertChangeable(day: string, { today, version }: SeenCalendar): void {
    this.assertSeen(version);
    if (day <= today) {
      throw new DayPassedError(day);
    }
  }

  /**
   * Suit une image remplacée à la médiathèque. La version avance : un écran ouvert sur
   * l'ancienne affiche ne la remettra pas. Ses dates suivent la leur, chacune à part.
   */
  repointPoster(from: string, to: string): boolean {
    const { settings } = this.plan;
    const shown = [settings.posterUrl, ...settings.slots.map(({ posterUrl }) => posterUrl)];
    if (!shown.includes(from)) {
      return false;
    }
    const moved = (url: string | null) => (url === from ? to : url);
    const slots = settings.slots.map((slot) => ({ ...slot, posterUrl: moved(slot.posterUrl) }));
    const next = { ...settings, posterUrl: moved(settings.posterUrl), slots };
    this.plan = { ...this.plan, settings: next };
    this.currentVersion += 1;
    return true;
  }

  toPersistence(): RecurringEventSnapshot {
    return {
      ...this.identity,
      ...this.plan.settings,
      venueId: this.plan.venueId,
      marks: [...this.marks.values()],
      version: this.currentVersion,
    };
  }

  private find(at: Occurrence): PlannedDay | undefined {
    const key = occurrenceKey(at);
    return this.calendar().find((planned) => occurrenceKey(planned) === key);
  }

  private setSkipped(at: Occurrence, skipped: boolean, seen: SeenCalendar): boolean {
    if (this.planned(at).skipped === skipped) {
      return false;
    }
    this.assertChangeable(at.day, seen);
    this.mark(at, { skipped });
    return true;
  }

  private assertSeen(version: number): void {
    assertSeenVersion(this.currentVersion, version, this.title);
  }

  private mark(
    { slotId, day }: Occurrence,
    change: Partial<Omit<DayMark, keyof Occurrence>>,
  ): void {
    const key = occurrenceKey({ slotId, day });
    const none = { slotId, day, added: false, skipped: false, themeId: null };
    this.marks = new Map([...this.marks, [key, { ...(this.marks.get(key) ?? none), ...change }]]);
    this.currentVersion += 1;
  }
}

/**
 * Compté sur les jours calculés, ajoutés compris : un jour ajouté peut tomber à l'heure
 * qu'un autre créneau vient de prendre. Deux créneaux qui se chevauchent, eux, sont permis.
 *
 * @throws {TooManyDaysError} trop de dates.
 * @throws {SlotsCollideError} deux créneaux le même jour, à la même heure.
 */
function assertFits({ settings }: RecurringPlan, marks: readonly DayMark[]): void {
  const days = plannedDays(settings, settings.slots, marks);
  if (days.length > MAX_DAYS) {
    throw new TooManyDaysError(MAX_DAYS);
  }
  const twin = days.find((at, i) => {
    const next = days[i + 1];
    return next !== undefined && next.day === at.day && next.startTime === at.startTime;
  });
  if (twin !== undefined) {
    throw new SlotsCollideError(twin.day, twin.startTime);
  }
}
