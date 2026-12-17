import { Injectable } from "@nestjs/common";

import { IdGenerator } from "../../../../platform/id/id-generator.js";
import type { CompanyScope } from "../../access/domain/company-scope.js";
import type { Event } from "../../event/domain/entities/event.js";
import type { RecurringEvent } from "../domain/entities/recurring-event.js";
import { touchesEveryDate, type PlanChanges } from "../domain/entities/recurring-plan.js";
import { assertStartTimeExists, dateContent } from "../domain/services/date-content.js";
import { effectsOnDates, type DateEffect } from "../domain/services/effects-on-dates.js";
import type { PlannedDay } from "../domain/services/recurring-calendar.js";
import { RecurringChoiceReader, type RecurringPlanPayload } from "./recurring-choices.js";
import { RecurringDesk } from "./recurring-support.js";

export interface AppliedChange {
  readonly changes: PlanChanges;
  readonly effects: readonly DateEffect[];
}

/**
 * Applique un changement au rendez-vous et à ses dates, **en mémoire**. L'aperçu
 * et la validation passent tous deux ici : ils ne peuvent pas se contredire.
 */
@Injectable()
export class RecurringChange {
  constructor(
    private readonly desk: RecurringDesk,
    private readonly choices: RecurringChoiceReader,
    private readonly ids: IdGenerator,
  ) {}

  /** `null` : le rendez-vous disait déjà cela. */
  async apply(
    recurring: RecurringEvent,
    dates: () => Promise<readonly Event[]>,
    { payload, version }: { readonly payload: RecurringPlanPayload; readonly version: number },
    scope: CompanyScope,
  ): Promise<AppliedChange | null> {
    const { venueId, themeIds, ...settings } = payload;
    const choices = await this.choices.read({ venueId, themeIds }, scope);
    const before = recurring.calendar();
    const changes = recurring.change(settings, choices, () => this.ids.next(), version);
    if (changes === null) {
      return null;
    }
    const held = await dates();
    const after = recurring.calendar();
    const today = this.desk.today();
    this.assertTimes(recurring, held, after, today);
    const themeOf = await this.desk.themesOf(
      after.map(({ themeId }) => themeId),
      scope,
    );
    // Le thème n'a pas changé : la date garde l'affiche et le texte qu'elle a déjà copiés.
    const contentFor = (event: Event, { day, themeId }: PlannedDay) =>
      dateContent(
        recurring,
        {
          day,
          slug: event.slug,
          theme: event.theme.themeId === themeId ? event.theme : themeOf(themeId),
        },
        () => this.ids.next(),
      );
    const everyDate = touchesEveryDate(changes);
    const effects = effectsOnDates(held, { before, after, everyDate, today }, contentFor);
    return { changes, effects };
  }

  /** Seules comptent les dates déjà créées : les autres se vérifient en préparant. */
  private assertTimes(
    recurring: RecurringEvent,
    dates: readonly Event[],
    after: readonly PlannedDay[],
    today: string,
  ): void {
    const alive = new Set(
      dates.flatMap(({ status, handEdited, originDay }) =>
        status === "draft" && !handEdited && originDay !== null ? [originDay] : [],
      ),
    );
    assertStartTimeExists(
      after.flatMap(({ day }) => (day > today && alive.has(day) ? [day] : [])),
      recurring.settings.startTime,
    );
  }
}
