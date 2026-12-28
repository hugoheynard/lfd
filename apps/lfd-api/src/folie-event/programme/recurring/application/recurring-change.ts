import { Injectable } from "@nestjs/common";

import { IdGenerator } from "../../../../platform/id/id-generator.js";
import type { CompanyScope } from "../../access/domain/company-scope.js";
import type { Event } from "../../event/domain/entities/event.js";
import type { RecurringEvent } from "../domain/entities/recurring-event.js";
import type { RecurringSlot } from "../domain/entities/recurring-slots.js";
import { UnknownSlotError } from "../domain/errors/recurring-errors.js";
import {
  slotsRecopied,
  touchesEveryDate,
  type PlanChanges,
} from "../domain/entities/recurring-plan.js";
import { assertStartTimesExist, dateContent } from "../domain/services/date-content.js";
import { effectsOnDates, type DateEffect } from "../domain/services/effects-on-dates.js";
import { occurrenceKey, type PlannedDay } from "../domain/services/recurring-calendar.js";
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
    const { venueId: _venueId, ...settings } = payload;
    const choices = await this.choices.read(payload, scope);
    const before = recurring.calendar();
    const slotsBefore = recurring.settings.slots;
    const changes = recurring.change(settings, choices, () => this.ids.next(), version);
    if (changes === null) {
      return null;
    }
    const held = await dates();
    const after = recurring.calendar();
    const today = this.desk.today();
    this.assertTimes(held, after, today);
    const themeOf = await this.desk.themesOf(
      after.map(({ themeId }) => themeId),
      scope,
    );
    // Un thème inchangé : la date garde l'affiche et le texte qu'elle en a déjà copiés. Sans
    // thème, ils viennent du créneau ou de l'événement récurrent, et suivent.
    const contentFor = (event: Event, { slotId, day, themeId }: PlannedDay) =>
      dateContent(
        recurring,
        {
          slot: slotOf(recurring, slotId),
          day,
          slug: event.slug,
          theme:
            themeId !== null && event.theme.themeId === themeId ? event.theme : themeOf(themeId),
        },
        () => this.ids.next(),
      );
    const everyDate = touchesEveryDate(changes);
    const touched = slotsRecopied(slotsBefore, recurring.settings.slots);
    const recopied = (slotId: string) => everyDate || touched.has(slotId);
    const effects = effectsOnDates(held, { before, after, recopied, today }, contentFor);
    return { changes, effects };
  }

  /** Seules comptent les dates déjà créées : les autres se vérifient en préparant. */
  private assertTimes(dates: readonly Event[], after: readonly PlannedDay[], today: string): void {
    const alive = new Set(
      dates.flatMap(({ status, handEdited, occurrence }) =>
        status === "draft" && !handEdited && occurrence !== null ? [occurrenceKey(occurrence)] : [],
      ),
    );
    assertStartTimesExist(
      after.filter((planned) => planned.day > today && alive.has(occurrenceKey(planned))),
    );
  }
}

/** @throws {UnknownSlotError} jamais : le calendrier ne rend que les jours de ses créneaux. */
function slotOf(recurring: RecurringEvent, id: string): RecurringSlot {
  const slot = recurring.slot(id);
  if (slot === null) {
    throw new UnknownSlotError();
  }
  return slot;
}
