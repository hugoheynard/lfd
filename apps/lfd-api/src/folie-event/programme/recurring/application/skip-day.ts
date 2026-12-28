import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { RECURRING_FACTS } from "../domain/recurring-facts.js";
import { dayFacts, RecurringDesk, recurringFact, type DayTarget } from "./recurring-support.js";

export class SkipDayCommand {
  constructor(
    readonly target: DayTarget,
    /** La personne a vu que la date était retouchée, et confirme. */
    readonly evenIfEdited: boolean,
  ) {}
}

/** Saute un jour. Sa date, si elle est en brouillon, est écartée et garde son numéro. */
@CommandHandler(SkipDayCommand)
export class SkipDayHandler implements ICommandHandler<SkipDayCommand, void> {
  constructor(private readonly desk: RecurringDesk) {}

  execute({ target, evenIfEdited }: SkipDayCommand): Promise<void> {
    return this.desk.changeDay(target, ({ recurring, date, seen }) => {
      if (!recurring.skip(target.at, seen)) {
        return null;
      }
      date?.setAside("skipped", { evenIfEdited });
      return recurringFact(recurring, RECURRING_FACTS.daySkipped, {
        ...dayFacts(recurring, target.at),
        number: date?.number ?? null,
      });
    });
  }
}
