import { Injectable } from "@nestjs/common";
import { instantToLocal } from "@lfd/contracts";

import { Clock } from "../../../../platform/time/clock.js";
import type { CompanyScope } from "../../access/domain/company-scope.js";
import type { Event } from "../../event/domain/entities/event.js";
import type { ThemeCopy } from "../../event/domain/entities/event-origin.js";
import { EventRepository } from "../../event/domain/ports/event.repository.js";
import { RecurringDates } from "../../event/domain/ports/recurring-dates.js";
import { ProgrammeDesk, type ProgrammeFact } from "../../shared/application/programme-desk.js";
import type { LocalizedText } from "../../shared/domain/localized-text.js";
import { ThemeReader } from "../../theme/domain/ports/theme.reader.js";
import type { RecurringEvent, SeenCalendar } from "../domain/entities/recurring-event.js";
import { RecurringEventNotFoundError } from "../domain/errors/recurring-errors.js";
import { RecurringEventRepository } from "../domain/ports/recurring-event.repository.js";
import { RECURRING_SUBJECT } from "../domain/recurring-facts.js";
import { NO_THEME } from "../domain/services/date-content.js";
import { occurrenceKey, type Occurrence } from "../domain/services/recurring-calendar.js";

export function recurringFact(
  recurring: RecurringEvent,
  type: ProgrammeFact["type"],
  details: Readonly<Record<string, unknown>> = {},
): ProgrammeFact {
  return {
    type,
    subjectType: RECURRING_SUBJECT,
    subjectId: recurring.id,
    subjectLabel: recurring.title,
    legalEntityId: recurring.legalEntityId,
    details,
  };
}

/** Trois cent vingt dates au plus, en une vingtaine de requêtes : large, même base lointaine. */
export const BATCH_TIMEOUT_MS = 20_000;

/**
 * Les clés d'occurrence déjà pourvues. Une date sortie du calendrier ne tient plus son
 * jour : s'il revient, il se prépare.
 */
export function daysTaken(dates: readonly Event[]): ReadonlySet<string> {
  return new Set(
    dates.flatMap(({ occurrence, archiveReason }) =>
      occurrence === null || archiveReason === "out_of_period" ? [] : [occurrenceKey(occurrence)],
    ),
  );
}

/** Le jour d'un geste, et l'heure de son créneau : deux cours peuvent se tenir ce jour-là. */
export function dayFacts(
  recurring: RecurringEvent,
  { slotId, day }: Occurrence,
): Readonly<Record<string, unknown>> {
  return { day, startTime: recurring.slot(slotId)?.startTime ?? null };
}

/** Le jour visé d'un créneau, la version du calendrier que l'écran montrait, et la personne. */
export interface DayTarget {
  readonly id: string;
  readonly at: Occurrence;
  readonly version: number;
  readonly staffUserId: string;
}

export interface DayGesture {
  readonly recurring: RecurringEvent;
  /** L'événement né de ce jour, s'il est préparé. */
  readonly date: Event | null;
  readonly seen: SeenCalendar;
  readonly scope: CompanyScope;
}

/** Ce qu'une date recopie d'un thème, ou de l'absence de thème. */
export type ThemeLookup = (id: string | null) => ThemeCopy<LocalizedText>;

/** Ce que tous les gestes d'un calendrier partagent : l'ordre des verrous, aujourd'hui, les thèmes. */
@Injectable()
export class RecurringDesk {
  constructor(
    private readonly desk: ProgrammeDesk,
    private readonly repository: RecurringEventRepository,
    private readonly dates: RecurringDates,
    private readonly events: EventRepository,
    private readonly themes: ThemeReader,
    private readonly clock: Clock,
  ) {}

  /** Aujourd'hui, à Paris. */
  today(): string {
    return instantToLocal(this.clock.now()).day;
  }

  /** @throws {RecurringEventNotFoundError} inconnu, ou hors périmètre. */
  async lock(id: string, scope: CompanyScope): Promise<RecurringEvent> {
    const recurring = await this.repository.load(id, scope);
    if (recurring === null) {
      throw new RecurringEventNotFoundError();
    }
    return recurring;
  }

  /**
   * Un geste sur un jour : le rendez-vous est verrouillé, **puis** sa date. Le
   * calendrier, la date et le fait s'écrivent ensemble ; `null`, rien ne s'écrit.
   */
  async changeDay(
    target: DayTarget,
    work: (gesture: DayGesture) => ProgrammeFact | null | Promise<ProgrammeFact | null>,
  ): Promise<void> {
    const scope = await this.desk.scopeOf(target.staffUserId);
    await this.desk.write(async () => {
      const recurring = await this.lock(target.id, scope);
      const date = await this.dateOf(recurring, target.at, scope);
      const held = date?.toPersistence().version;
      const seen = { today: this.today(), version: target.version };
      const fact = await work({ recurring, date, seen, scope });
      if (fact !== null) {
        await this.repository.saveCalendar(recurring, scope);
      }
      if (fact !== null && date !== null && date.toPersistence().version !== held) {
        await this.events.save(date, scope, this.clock.now());
      }
      return fact;
    });
  }

  /** Ce que chaque thème cité donne à recopier, en une lecture. */
  async themesOf(ids: readonly (string | null)[], scope: CompanyScope): Promise<ThemeLookup> {
    const cited = [...new Set(ids.flatMap((id) => id ?? []))];
    const copies = new Map(
      (await this.themes.among(cited, scope)).map(({ id, posterUrl, text }) => [
        id,
        { themeId: id, posterUrl, text },
      ]),
    );
    return (id) => (id === null ? NO_THEME : (copies.get(id) ?? NO_THEME));
  }

  /** Un jour que le calendrier ne connaît pas n'a pas de date : on ne la cherche pas. */
  private dateOf(
    recurring: RecurringEvent,
    at: Occurrence,
    scope: CompanyScope,
  ): Promise<Event | null> {
    return recurring.knows(at) ? this.dates.load(recurring.id, at, scope) : Promise.resolve(null);
  }
}
