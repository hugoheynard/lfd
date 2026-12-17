import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { choiceOf, EventChoiceReader } from "../../event/application/event-choices.js";
import { RECURRING_FACTS } from "../domain/recurring-facts.js";
import { RecurringDesk, recurringFact, type DayTarget } from "./recurring-support.js";

export class ChooseDayThemeCommand {
  constructor(
    readonly target: DayTarget,
    /** `null` : le jour reprend le thème de la rotation. */
    readonly themeId: string | null,
    /** Recopie l'affiche et le texte même sur une date retouchée. */
    readonly evenIfEdited: boolean,
  ) {}
}

/** Choisit le thème d'un jour, et le recopie sur sa date si personne ne l'a retouchée. */
@CommandHandler(ChooseDayThemeCommand)
export class ChooseDayThemeHandler implements ICommandHandler<ChooseDayThemeCommand, void> {
  constructor(
    private readonly desk: RecurringDesk,
    private readonly choices: EventChoiceReader,
  ) {}

  execute({ target, themeId, evenIfEdited }: ChooseDayThemeCommand): Promise<void> {
    const { day } = target;
    return this.desk.changeDay(target, async ({ recurring, date, seen, scope }) => {
      const theme = await this.choices.theme(themeId, scope);
      const chosen = recurring.imposeTheme(day, choiceOf(theme), seen);
      const next = recurring.planned(day).themeId;
      const themeOf = await this.desk.themesOf([next], scope);
      const copied = date?.takeTheme(themeOf(next), { evenIfEdited }) ?? false;
      if (!chosen && !copied) {
        return null;
      }
      if (!chosen) {
        recurring.assertChangeable(day, seen);
      }
      return recurringFact(recurring, RECURRING_FACTS.dayThemeChosen, {
        day,
        theme: theme?.name ?? null,
        number: date?.number ?? null,
      });
    });
  }
}
