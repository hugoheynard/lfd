import {
  assertSelectable,
  type Choice,
  type EventChoices,
} from "../../../event/domain/entities/event-choices.js";
import { assertSeenVersion } from "../../../shared/domain/seen-version.js";
import {
  DayAlreadyPlannedError,
  DayNotPlannedError,
  DayOutOfPeriodError,
  DayPassedError,
  InvalidRecurringSettingsError,
  TooManyDaysError,
} from "../errors/recurring-errors.js";
import { plannedDays, type DayMark, type PlannedDay } from "../services/recurring-calendar.js";
import {
  checkedSettings,
  isCalendarDay,
  type RecurringSettings,
  type RecurringSettingsInput,
} from "./recurring-settings.js";

export interface RecurringEventIdentity {
  readonly id: string;
  readonly legalEntityId: string;
}

export interface RecurringEventSnapshot extends RecurringEventIdentity, RecurringSettings {
  readonly venueId: string;
  /** La rotation, dans l'ordre ; un seul thème vaut pour toute la période. */
  readonly rotation: readonly string[];
  readonly marks: readonly DayMark[];
  readonly version: number;
}

/** Un geste sur un jour : le calendrier que la personne voyait, et aujourd'hui. */
export interface SeenCalendar {
  readonly today: string;
  readonly version: number;
}

const MAX_DAYS = 80;
const MAX_ROTATION = 60;

/**
 * **Un rendez-vous** : la cadence, les réglages que chaque date recopie, et les
 * jours sautés, ajoutés ou au thème choisi. D'une seule société et pour toujours.
 *
 * Il ne tient pas ses dates : chacune est un événement complet. Son verrou, lui,
 * les protège : on le charge toujours **avant** elles.
 */
export class RecurringEvent {
  private constructor(
    private readonly identity: RecurringEventIdentity,
    readonly settings: RecurringSettings,
    readonly venueId: string,
    private readonly rotation: readonly string[],
    private marks: ReadonlyMap<string, DayMark>,
    private currentVersion: number,
  ) {}

  static declare(
    identity: RecurringEventIdentity,
    input: RecurringSettingsInput,
    choices: { readonly venue: Choice; readonly rotation: readonly Choice[] },
    nextId: () => string,
  ): RecurringEvent {
    const { venue, rotation } = choices;
    if (rotation.length > MAX_ROTATION) {
      throw new InvalidRecurringSettingsError(
        `Une rotation compte ${String(MAX_ROTATION)} thèmes au plus.`,
      );
    }
    for (const choice of [{ venue, theme: null }, ...rotation.map(themeOnly)]) {
      assertSelectable(identity.legalEntityId, choice, null);
    }
    const settings = checkedSettings(input, nextId);
    const themeIds = rotation.map(({ id }) => id);
    return new RecurringEvent(identity, settings, venue.id, themeIds, new Map(), 1);
  }

  static rehydrate(row: RecurringEventSnapshot): RecurringEvent {
    const { id, legalEntityId, venueId, rotation, marks, version, ...settings } = row;
    const byDay = new Map(marks.map((mark) => [mark.day, mark]));
    return new RecurringEvent({ id, legalEntityId }, settings, venueId, rotation, byDay, version);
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

  knows(day: string): boolean {
    return this.calendar().some((planned) => planned.day === day);
  }

  /** @throws {DayNotPlannedError} ce jour n'est pas au calendrier. */
  planned(day: string): PlannedDay {
    const found = this.calendar().find((planned) => planned.day === day);
    if (found === undefined) {
      throw new DayNotPlannedError(day);
    }
    return found;
  }

  /** `false` : déjà sauté. */
  skip(day: string, seen: SeenCalendar): boolean {
    return this.setSkipped(day, true, seen);
  }

  /** `false` : il n'était pas sauté. */
  resume(day: string, seen: SeenCalendar): boolean {
    return this.setSkipped(day, false, seen);
  }

  /**
   * Ajoute un jour hors cadence, dans la période. `false` : déjà ajouté.
   *
   * @throws {DayAlreadyPlannedError} la cadence le prévoit, ou il a été sauté.
   */
  add(day: string, seen: SeenCalendar): boolean {
    const { startsOn, endsOn } = this.settings;
    const calendar = this.calendar();
    const planned = calendar.find((known) => known.day === day);
    if (planned !== undefined) {
      if (planned.added && !planned.skipped) {
        return false;
      }
      throw new DayAlreadyPlannedError(day, planned.skipped);
    }
    this.assertChangeable(day, seen);
    if (!isCalendarDay(day) || day < startsOn || day > endsOn) {
      throw new DayOutOfPeriodError(day, startsOn, endsOn);
    }
    if (calendar.length >= MAX_DAYS) {
      throw new TooManyDaysError(MAX_DAYS);
    }
    this.mark(day, { added: true });
    return true;
  }

  /** Choisit le thème d'un jour ; `null` : il reprend celui de la rotation. `false` : c'était déjà le cas. */
  imposeTheme(day: string, theme: Choice | null, seen: SeenCalendar): boolean {
    const { themeId, themeImposed } = this.planned(day);
    const held = themeImposed ? themeId : null;
    if (held === (theme?.id ?? null)) {
      return false;
    }
    this.assertChangeable(day, seen);
    assertSelectable(this.legalEntityId, { venue: null, theme }, { venueId: null, themeId });
    this.mark(day, { themeId: theme?.id ?? null });
    return true;
  }

  /**
   * Les jours à créer : à venir, ni sautés ni déjà pourvus. Vide, il n'y a rien
   * à faire, même pour un envoi rejoué.
   *
   * @throws {StaleVersionError} le calendrier a changé depuis.
   */
  daysToPrepare(prepared: ReadonlySet<string>, seen: SeenCalendar): readonly PlannedDay[] {
    const days = this.calendar().filter(
      ({ day, skipped }) => day > seen.today && !skipped && !prepared.has(day),
    );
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

  toPersistence(): RecurringEventSnapshot {
    return {
      ...this.identity,
      ...this.settings,
      venueId: this.venueId,
      rotation: this.rotation,
      marks: [...this.marks.values()],
      version: this.currentVersion,
    };
  }

  private calendar(): readonly PlannedDay[] {
    return plannedDays(this.settings, this.rotation, [...this.marks.values()]);
  }

  private setSkipped(day: string, skipped: boolean, seen: SeenCalendar): boolean {
    if (this.planned(day).skipped === skipped) {
      return false;
    }
    this.assertChangeable(day, seen);
    this.mark(day, { skipped });
    return true;
  }

  private assertSeen(version: number): void {
    assertSeenVersion(this.currentVersion, version, this.title);
  }

  private mark(day: string, change: Partial<Omit<DayMark, "day">>): void {
    const held = this.marks.get(day) ?? { day, added: false, skipped: false, themeId: null };
    this.marks = new Map([...this.marks, [day, { ...held, ...change }]]);
    this.currentVersion += 1;
  }
}

function themeOnly(theme: Choice): EventChoices {
  return { venue: null, theme };
}
