import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { choiceOf, EventChoiceReader } from "../../event/application/event-choices.js";
import { NO_LOOK, shownLook } from "../domain/entities/recurring-look.js";
import { RECURRING_FACTS } from "../domain/recurring-facts.js";
import { dayFacts, RecurringDesk, recurringFact, type DayTarget } from "./recurring-support.js";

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
    const { at } = target;
    return this.desk.changeDay(target, async ({ recurring, date, seen, scope }) => {
      const theme = await this.choices.theme(themeId, scope);
      const chosen = recurring.imposeTheme(at, choiceOf(theme), seen);
      const next = recurring.planned(at).themeId;
      const themeOf = await this.desk.themesOf([next], scope);
      const slot = recurring.slot(at.slotId);
      const look = shownLook(themeOf(next), slot ?? NO_LOOK, recurring.settings);
      const copied = date?.takeTheme(look, { evenIfEdited }) ?? false;
      if (!chosen && !copied) {
        return null;
      }
      if (!chosen) {
        recurring.assertChangeable(at.day, seen);
      }
      return recurringFact(recurring, RECURRING_FACTS.dayThemeChosen, {
        ...dayFacts(recurring, at),
        theme: theme?.name ?? null,
        number: date?.number ?? null,
      });
    });
  }
}
