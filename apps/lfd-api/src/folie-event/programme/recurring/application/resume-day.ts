import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { IdGenerator } from "../../../../platform/id/id-generator.js";
import { dateContent } from "../domain/services/date-content.js";
import { RECURRING_FACTS } from "../domain/recurring-facts.js";
import { RecurringDesk, recurringFact, type DayTarget } from "./recurring-support.js";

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
    const { day } = target;
    return this.desk.changeDay(target, async ({ recurring, date, seen, scope }) => {
      if (!recurring.resume(day, seen)) {
        return null;
      }
      if (date !== null) {
        const { themeId } = recurring.planned(day);
        const themeOf = await this.desk.themesOf([themeId], scope);
        const copied = { day, slug: date.slug, theme: themeOf(themeId) };
        date.bringBack(dateContent(recurring, copied, () => this.ids.next()));
      }
      return recurringFact(recurring, RECURRING_FACTS.dayResumed, {
        day,
        number: date?.number ?? null,
      });
    });
  }
}
