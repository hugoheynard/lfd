import { Logger } from "@nestjs/common";
import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { Clock } from "../../../../platform/time/clock.js";
import { parisDay } from "../../../basket/application/services/paris-day.js";
import type { PlannedColumn } from "../../domain/entities/planned-column.js";
import { PlannedColumnRepository } from "../../domain/ports/planned-column.repository.js";
import { PlannedColumnRoutingReminder } from "../services/planned-column-routing-reminder.js";
import { RemindUnroutedPlannedColumnsCommand } from "./remind-unrouted-planned-columns.command.js";
import { PLANNER_BATCH, PLANNER_SWEEP_DAYS } from "./sweep-planned-columns.handler.js";

/** Le rappel part au plus tôt trois heures avant le gel (décidé par Hugo le 2026-12-06). */
export const ROUTING_REMINDER_LEAD_MS = 3 * 60 * 60 * 1000;

/**
 * **Le rappel avant le gel** — lancé par le cron juste après le balayage, qui
 * a rangé l'instant de gel à jour : chaque commande planifiée remplie, sans
 * mode ni heure, dont le gel tombe dans les trois heures, sonne la cloche du
 * staff. Une panne de la cloche est journalisée et n'arrête pas les autres :
 * le passage suivant la redemande, et l'anti-doublon tient le reste.
 *
 * @sans-journal un rappel n'écrit rien : la notice est sa seule trace.
 */
@CommandHandler(RemindUnroutedPlannedColumnsCommand)
export class RemindUnroutedPlannedColumnsHandler implements ICommandHandler<
  RemindUnroutedPlannedColumnsCommand,
  number
> {
  private readonly logger = new Logger(RemindUnroutedPlannedColumnsHandler.name);

  constructor(
    private readonly columns: PlannedColumnRepository,
    private readonly reminder: PlannedColumnRoutingReminder,
    private readonly clock: Clock,
  ) {}

  /** @returns le nombre de commandes rappelées dans ce passage. */
  async execute(): Promise<number> {
    const now = this.clock.now();
    const drafts = await this.columns.draftsToSweep(
      { lastDay: parisDay(now).plusDays(PLANNER_SWEEP_DAYS), now },
      PLANNER_BATCH,
    );
    let reminded = 0;
    for (const column of drafts) {
      const freezesAt = freezeSoon(column, now);
      if (freezesAt === null) {
        continue;
      }
      try {
        await this.reminder.remind(column, freezesAt, now);
        reminded += 1;
      } catch (error) {
        this.logger.error(
          `Rappel de la colonne ${column.id} sans mode ni heure non sonné, redemandé au prochain passage : ${String(error)}`,
        );
      }
    }
    return reminded;
  }
}

/** Le gel d'une colonne remplie sans acheminement, s'il tombe dans le délai ; sinon `null`. */
function freezeSoon(column: PlannedColumn, now: Date): Date | null {
  const at = column.convertsAt;
  if (!column.hasLines || column.hasRouting || at === null) {
    return null;
  }
  const left = at.getTime() - now.getTime();
  return left > 0 && left <= ROUTING_REMINDER_LEAD_MS ? at : null;
}
