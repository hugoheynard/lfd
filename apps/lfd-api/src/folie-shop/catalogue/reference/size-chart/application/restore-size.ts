import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../../platform/database/unit-of-work.js";
import { Journal } from "../../../../../platform/journal/journal.js";

import { SizeChartRepository } from "../domain/ports/size-chart.repository.js";
import { SIZE_CHART_FACTS } from "../domain/size-chart-facts.js";
import { requireSizeChart, saveSizeChart } from "./size-chart-support.js";

export class RestoreSizeCommand {
  constructor(
    readonly sizeChartId: string,
    readonly code: string,
  ) {}
}

/** Rend une taille retirée de nouveau utilisable pour une nouvelle déclinaison. */
@CommandHandler(RestoreSizeCommand)
export class RestoreSizeHandler implements ICommandHandler<RestoreSizeCommand, void> {
  constructor(
    private readonly charts: SizeChartRepository,
    private readonly journal: Journal,
    private readonly uow: UnitOfWork,
  ) {}

  async execute(command: RestoreSizeCommand): Promise<void> {
    const chart = await requireSizeChart(this.charts, command.sizeChartId);
    if (!chart.restoreSize(command.code)) {
      return;
    }
    await saveSizeChart(
      { charts: this.charts, journal: this.journal, uow: this.uow },
      chart,
      SIZE_CHART_FACTS.sizeRestored,
      { code: command.code.trim() },
    );
  }
}
