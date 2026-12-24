import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { IdGenerator } from "../../../../platform/id/id-generator.js";
import { dateContent } from "../domain/services/date-content.js";
import { RECURRING_FACTS } from "../domain/recurring-facts.js";
import { dayFacts, RecurringDesk, recurringFact, type DayTarget } from "./recurring-support.js";

export class ResumeDayCommand {
  constructor(readonly target: DayTarget) {}
}

/** Reprend un jour sauté : le MÊME événement revient, s'il existait. */
@CommandHandler(ResumeDayCommand)
export class ResumeDayHandler implements ICommandHandler<ResumeDayCommand, void> {
  constructor(
    private readonly desk: RecurringDesk,
    private readonly ids: IdGenerator,
  ) {}

  execute({ target }: ResumeDayCommand): Promise<void> {
    const { at } = target;
    return this.desk.changeDay(target, async ({ recurring, date, seen, scope }) => {
      if (!recurring.resume(at, seen)) {
        return null;
      }
      const slot = recurring.slot(at.slotId);
      if (date !== null && slot !== null) {
        const { themeId } = recurring.planned(at);
        const themeOf = await this.desk.themesOf([themeId], scope);
        const copied = { slot, day: at.day, slug: date.slug, theme: themeOf(themeId) };
        date.bringBack(dateContent(recurring, copied, () => this.ids.next()));
      }
      return recurringFact(recurring, RECURRING_FACTS.dayResumed, {
        ...dayFacts(recurring, at),
        number: date?.number ?? null,
      });
    });
  }
}
