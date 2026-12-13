import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../../platform/database/unit-of-work.js";
import { Journal } from "../../../../../platform/journal/journal.js";

import { SizeChartRepository } from "../domain/ports/size-chart.repository.js";
import { SIZE_CHART_FACTS } from "../domain/size-chart-facts.js";
import { requireSizeChart, saveSizeChart } from "./size-chart-support.js";

export class RestoreSizeChartCommand {
  constructor(readonly sizeChartId: string) {}
}

/** Remet une grille archivée en service. Une grille en service ne bouge pas. */
@CommandHandler(RestoreSizeChartCommand)
export class RestoreSizeChartHandler implements ICommandHandler<RestoreSizeChartCommand, void> {
  constructor(
    private readonly charts: SizeChartRepository,
    private readonly journal: Journal,
    private readonly uow: UnitOfWork,
  ) {}

  async execute(command: RestoreSizeChartCommand): Promise<void> {
    const chart = await requireSizeChart(this.charts, command.sizeChartId);
    if (!chart.restore()) {
      return;
    }
    await saveSizeChart(
      { charts: this.charts, journal: this.journal, uow: this.uow },
      chart,
      SIZE_CHART_FACTS.restored,
    );
  }
}
