import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../../platform/database/unit-of-work.js";
import { Journal } from "../../../../../platform/journal/journal.js";

import { SizeChartRepository } from "../domain/ports/size-chart.repository.js";
import { SIZE_CHART_FACTS } from "../domain/size-chart-facts.js";
import { requireSizeChart, saveSizeChart } from "./size-chart-support.js";

export class ArchiveSizeChartCommand {
  constructor(readonly sizeChartId: string) {}
}

/**
 * Archive la grille : plus proposée, les déclinaisons existantes la gardent.
 * Archiver une grille archivée ne fait rien.
 */
@CommandHandler(ArchiveSizeChartCommand)
export class ArchiveSizeChartHandler implements ICommandHandler<ArchiveSizeChartCommand, void> {
  constructor(
    private readonly charts: SizeChartRepository,
    private readonly journal: Journal,
    private readonly uow: UnitOfWork,
  ) {}

  async execute(command: ArchiveSizeChartCommand): Promise<void> {
    const chart = await requireSizeChart(this.charts, command.sizeChartId);
    if (!chart.archive()) {
      return;
    }
    await saveSizeChart(
      { charts: this.charts, journal: this.journal, uow: this.uow },
      chart,
      SIZE_CHART_FACTS.archived,
    );
  }
}
