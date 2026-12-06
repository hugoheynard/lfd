import { Controller, HttpCode, Post, UseGuards } from "@nestjs/common";
import { CommandBus } from "@nestjs/cqrs";

import { Public } from "../../../platform/auth/public.decorator.js";
import { RecomputeGuard } from "../../../platform/auth/recompute.guard.js";
import { Idempotent } from "../../../platform/shared/http/idempotent.decorator.js";
import { RemindUnroutedPlannedColumnsCommand } from "../application/commands/remind-unrouted-planned-columns.command.js";
import {
  type PlannerSweepReport,
  SweepPlannedColumnsCommand,
} from "../application/commands/sweep-planned-columns.command.js";

/**
 * Le balayage du planificateur des pros, appelé par le cron des CINQ MINUTES
 * du Worker (`refreshSweeps`) : une colonne se commande quinze minutes avant
 * la première fermeture de ses lignes, et une heure de retard serait une
 * heure limite manquée. Même porte machine-à-machine que les autres balayages.
 *
 * Après le balayage, qui range les gels à jour, le rappel des commandes
 * remplies sans mode ni heure dont le gel approche ; la route rend le compte
 * du balayage seul.
 */
@Controller("admin/planner/sweep")
@Public()
@UseGuards(RecomputeGuard)
export class PlannerSweepController {
  constructor(private readonly commands: CommandBus) {}

  @Post()
  @HttpCode(200)
  @Idempotent(
    "appelée par la machine sous RecomputeGuard : rejouée, une colonne convertie, refusée ou manquée a quitté le brouillon et n'est plus lue ; la commande d'une colonne est unique en base (orders_one_per_planned_column), et l'issue s'écrit sous la version lue ; le rappel au staff est unique par colonne et par gel (anti-doublon de la cloche)",
  )
  async sweep(): Promise<PlannerSweepReport> {
    const report = await this.commands.execute<SweepPlannedColumnsCommand, PlannerSweepReport>(
      new SweepPlannedColumnsCommand(),
    );
    await this.commands.execute<RemindUnroutedPlannedColumnsCommand, number>(
      new RemindUnroutedPlannedColumnsCommand(),
    );
    return report;
  }
}
