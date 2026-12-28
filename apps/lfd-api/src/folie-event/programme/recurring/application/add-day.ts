import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { RECURRING_FACTS } from "../domain/recurring-facts.js";
import { dayFacts, RecurringDesk, recurringFact, type DayTarget } from "./recurring-support.js";

export class AddDayCommand {
  constructor(readonly target: DayTarget) {}
}

/** Ajoute un jour hors cadence. Sa date se crée ensuite, en préparant. */
@CommandHandler(AddDayCommand)
export class AddDayHandler implements ICommandHandler<AddDayCommand, void> {
  constructor(private readonly desk: RecurringDesk) {}

  execute({ target }: AddDayCommand): Promise<void> {
    return this.desk.changeDay(target, ({ recurring, seen }) =>
      recurring.add(target.at, seen)
        ? recurringFact(recurring, RECURRING_FACTS.dayAdded, dayFacts(recurring, target.at))
        : null,
    );
  }
}
