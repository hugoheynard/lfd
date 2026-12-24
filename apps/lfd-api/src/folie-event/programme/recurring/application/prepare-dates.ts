import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { IdGenerator } from "../../../../platform/id/id-generator.js";
import { Clock } from "../../../../platform/time/clock.js";
import { EventRegistry } from "../../event/application/event-registry.js";
import { Event } from "../../event/domain/entities/event.js";
import { RecurringDates } from "../../event/domain/ports/recurring-dates.js";
import { ProgrammeDesk } from "../../shared/application/programme-desk.js";
import type { RecurringEvent } from "../domain/entities/recurring-event.js";
import { PreparationInterruptedError } from "../domain/errors/recurring-errors.js";
import { RECURRING_FACTS } from "../domain/recurring-facts.js";
import { assertStartTimesExist, dateContent } from "../domain/services/date-content.js";
import { occurrenceKey, type PlannedDay } from "../domain/services/recurring-calendar.js";
import {
  BATCH_TIMEOUT_MS,
  daysTaken,
  RecurringDesk,
  recurringFact,
  type ThemeLookup,
} from "./recurring-support.js";

export class PrepareDatesCommand {
  constructor(
    readonly id: string,
    readonly version: number,
    readonly staffUserId: string,
  ) {}
}

/**
 * Crée en brouillon les dates à venir qui manquent, toutes ou aucune. Une date
 * sortie puis revenue dans la période est ranimée : même événement, même numéro.
 */
@CommandHandler(PrepareDatesCommand)
export class PrepareDatesHandler implements ICommandHandler<PrepareDatesCommand, void> {
  constructor(
    private readonly programme: ProgrammeDesk,
    private readonly desk: RecurringDesk,
    private readonly dates: RecurringDates,
    private readonly registry: EventRegistry,
    private readonly ids: IdGenerator,
    private readonly clock: Clock,
  ) {}

  async execute({ id, version, staffUserId }: PrepareDatesCommand): Promise<void> {
    const scope = await this.programme.scopeOf(staffUserId);
    await this.programme.write(
      async () => {
        const recurring = await this.desk.lock(id, scope);
        const held = await this.dates.loadAll(id, scope);
        const seen = { today: this.desk.today(), version };
        const days = recurring.daysToPrepare(daysTaken(held), seen);
        const [first] = days;
        if (first === undefined) {
          return null;
        }
        await this.programme.assertInService(recurring.legalEntityId);
        assertStartTimesExist(days);
        const themeOf = await this.desk.themesOf(
          days.map(({ themeId }) => themeId),
          scope,
        );
        const revived = this.revive(recurring, days, held, themeOf);
        const back = new Set(revived.map(keyOf));
        const missing = days.filter((planned) => !back.has(occurrenceKey(planned)));
        await this.dates.saveAll(revived, scope, this.clock.now());
        await this.dates.insertAll(await this.draftsFor(recurring, missing, themeOf), scope);
        return recurringFact(recurring, RECURRING_FACTS.prepared, {
          count: days.length,
          firstDay: first.day,
          lastDay: days.at(-1)?.day ?? first.day,
        });
      },
      { timeoutMs: BATCH_TIMEOUT_MS, onTimeout: () => new PreparationInterruptedError() },
    );
  }

  private revive(
    recurring: RecurringEvent,
    days: readonly PlannedDay[],
    held: readonly Event[],
    themeOf: ThemeLookup,
  ): readonly Event[] {
    const byOccurrence = new Map(held.map((event) => [keyOf(event), event]));
    return days.flatMap((planned) => {
      const event = byOccurrence.get(occurrenceKey(planned));
      const slot = recurring.slot(planned.slotId);
      if (event === undefined || slot === null) {
        return [];
      }
      const { day, themeId } = planned;
      const copied = { slot, day, slug: event.slug, theme: themeOf(themeId) };
      event.bringBack(dateContent(recurring, copied, () => this.ids.next()));
      return [event];
    });
  }

  private async draftsFor(
    recurring: RecurringEvent,
    days: readonly PlannedDay[],
    themeOf: ThemeLookup,
  ): Promise<readonly Event[]> {
    if (days.length === 0) {
      return [];
    }
    const identities = await this.registry.identities(recurring.legalEntityId, days.length);
    const born = identities.flatMap((identity, i) => {
      const planned = days[i];
      const slot = planned === undefined ? null : recurring.slot(planned.slotId);
      return planned === undefined || slot === null ? [] : [{ identity, slot, ...planned }];
    });
    const slugs = await this.registry.freeSlugs(
      born.map(({ identity, slot, day }) => ({
        title: slot.title?.fr ?? recurring.title,
        number: identity.number,
        day,
      })),
    );
    return born.map(({ identity, slot, day, themeId }, i) => {
      const slug = slugs[i] ?? identity.number.toLowerCase();
      const content = dateContent(recurring, { slot, day, slug, theme: themeOf(themeId) }, () =>
        this.ids.next(),
      );
      return Event.dateOf(
        identity,
        { recurringEventId: recurring.id, slotId: slot.id, day },
        content,
      );
    });
  }
}

/** `null` : un événement isolé, que ses dates ne comptent pas. */
function keyOf({ occurrence }: Event): string | null {
  return occurrence === null ? null : occurrenceKey(occurrence);
}
