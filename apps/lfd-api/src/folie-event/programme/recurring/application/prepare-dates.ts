import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { IdGenerator } from "../../../../platform/id/id-generator.js";
import type { CompanyScope } from "../../access/domain/company-scope.js";
import { EventRegistry } from "../../event/application/event-registry.js";
import { Event } from "../../event/domain/entities/event.js";
import { RecurringDates } from "../../event/domain/ports/recurring-dates.js";
import { ProgrammeDesk } from "../../shared/application/programme-desk.js";
import type { RecurringEvent } from "../domain/entities/recurring-event.js";
import { PreparationInterruptedError } from "../domain/errors/recurring-errors.js";
import { RECURRING_FACTS } from "../domain/recurring-facts.js";
import { assertStartTimeExists, dateContent } from "../domain/services/date-content.js";
import type { PlannedDay } from "../domain/services/recurring-calendar.js";
import { RecurringDesk, recurringFact } from "./recurring-support.js";

export class PrepareDatesCommand {
  constructor(
    readonly id: string,
    readonly version: number,
    readonly staffUserId: string,
  ) {}
}

/** Quatre-vingts dates au plus, en une quinzaine de requêtes : large, même base lointaine. */
const PREPARATION_TIMEOUT_MS = 20_000;

/** Crée en brouillon les dates à venir qui manquent, toutes ou aucune. Déjà là, une date n'est pas touchée. */
@CommandHandler(PrepareDatesCommand)
export class PrepareDatesHandler implements ICommandHandler<PrepareDatesCommand, void> {
  constructor(
    private readonly programme: ProgrammeDesk,
    private readonly desk: RecurringDesk,
    private readonly dates: RecurringDates,
    private readonly registry: EventRegistry,
    private readonly ids: IdGenerator,
  ) {}

  async execute({ id, version, staffUserId }: PrepareDatesCommand): Promise<void> {
    const scope = await this.programme.scopeOf(staffUserId);
    await this.programme.write(
      async () => {
        const recurring = await this.desk.lock(id, scope);
        const prepared = await this.dates.preparedDays(id, scope);
        const days = recurring.daysToPrepare(prepared, { today: this.desk.today(), version });
        const [first] = days;
        if (first === undefined) {
          return null;
        }
        await this.programme.assertInService(recurring.legalEntityId);
        await this.dates.insertAll(await this.draftsFor(recurring, days, scope), scope);
        return recurringFact(recurring, RECURRING_FACTS.prepared, {
          count: days.length,
          firstDay: first.day,
          lastDay: days.at(-1)?.day ?? first.day,
        });
      },
      { timeoutMs: PREPARATION_TIMEOUT_MS, onTimeout: () => new PreparationInterruptedError() },
    );
  }

  private async draftsFor(
    recurring: RecurringEvent,
    days: readonly PlannedDay[],
    scope: CompanyScope,
  ): Promise<readonly Event[]> {
    assertStartTimeExists(
      days.map(({ day }) => day),
      recurring.settings.startTime,
    );
    const themeOf = await this.desk.themesOf(
      days.map(({ themeId }) => themeId),
      scope,
    );
    const identities = await this.registry.identities(recurring.legalEntityId, days.length);
    const born = identities.flatMap((identity, i) => {
      const planned = days[i];
      return planned === undefined ? [] : [{ identity, ...planned }];
    });
    const slugs = await this.registry.freeSlugs(
      recurring.title,
      born.map(({ identity, day }) => ({ number: identity.number, day })),
    );
    return born.map(({ identity, day, themeId }, i) => {
      const slug = slugs[i] ?? identity.number.toLowerCase();
      const content = dateContent(recurring, { day, slug, theme: themeOf(themeId) }, () =>
        this.ids.next(),
      );
      return Event.dateOf(identity, { recurringEventId: recurring.id, day }, content);
    });
  }
}
