import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../../platform/database/unit-of-work.js";
import { Journal } from "../../../../../platform/journal/journal.js";

import { SizeChartRepository } from "../domain/ports/size-chart.repository.js";
import { SIZE_CHART_FACTS } from "../domain/size-chart-facts.js";
import { requireSizeChart, saveSizeChart } from "./size-chart-support.js";

export class DeleteSizeChartCommand {
  constructor(readonly sizeChartId: string) {}
}

/**
 * Supprime une grille **archivée** : elle sort de tous les écrans, la ligne
 * reste en base et le journal garde son nom. Une grille en service se refuse
 * (`SizeChartNotArchivedError`) : on ne supprime pas par erreur ce qui sert.
 */
@CommandHandler(DeleteSizeChartCommand)
export class DeleteSizeChartHandler implements ICommandHandler<DeleteSizeChartCommand, void> {
  constructor(
    private readonly charts: SizeChartRepository,
    private readonly journal: Journal,
    private readonly uow: UnitOfWork,
  ) {}

  async execute(command: DeleteSizeChartCommand): Promise<void> {
    const chart = await requireSizeChart(this.charts, command.sizeChartId);
    chart.delete();
    await saveSizeChart(
      { charts: this.charts, journal: this.journal, uow: this.uow },
      chart,
      SIZE_CHART_FACTS.deleted,
    );
  }
}
