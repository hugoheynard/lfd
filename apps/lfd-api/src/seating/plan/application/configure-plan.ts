import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { SEATING_FACTS } from "../../journal/seating-journal.js";
import type { PlanSettings } from "../domain/entities/plan-settings.js";
import { PlanDesk, type PlanTarget } from "./plan-desk.js";

export class ConfigureSeatingPlanCommand {
  constructor(
    readonly target: PlanTarget,
    readonly settings: PlanSettings,
  ) {}
}

/** Règle qui s'assoit, si l'on sert un repas et la date limite des clients. Identique, rien ne s'écrit. */
@CommandHandler(ConfigureSeatingPlanCommand)
export class ConfigureSeatingPlanHandler implements ICommandHandler<
  ConfigureSeatingPlanCommand,
  void
> {
  constructor(private readonly desk: PlanDesk) {}

  execute({ target, settings }: ConfigureSeatingPlanCommand): Promise<void> {
    return this.desk.change(target, (plan, { categories }) => {
      const { servesMeal, guestDeadlineHours } = settings;
      return plan.configure(
        settings,
        categories.map(({ id }) => id),
      )
        ? {
            type: SEATING_FACTS.planConfigured,
            details: {
              seatedCategoryCount: new Set(settings.seatedCategoryIds).size,
              servesMeal,
              guestDeadlineHours,
            },
          }
        : null;
    });
  }
}
