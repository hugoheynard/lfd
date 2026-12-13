import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../../platform/database/unit-of-work.js";
import { Journal } from "../../../../../platform/journal/journal.js";

import { SizeChartRepository } from "../domain/ports/size-chart.repository.js";
import { SIZE_CHART_FACTS } from "../domain/size-chart-facts.js";
import { requireSizeChart, saveSizeChart } from "./size-chart-support.js";

export class ReorderSizesCommand {
  constructor(
    readonly sizeChartId: string,
    readonly codes: readonly string[],
  ) {}
}

/**
 * Range les tailles de la grille — toutes, retirées comprises
 * (`SizeChart.reorder`). Le même ordre renvoyé ne s'écrit pas.
 */
@CommandHandler(ReorderSizesCommand)
export class ReorderSizesHandler implements ICommandHandler<ReorderSizesCommand, void> {
  constructor(
    private readonly charts: SizeChartRepository,
    private readonly journal: Journal,
    private readonly uow: UnitOfWork,
  ) {}

  async execute(command: ReorderSizesCommand): Promise<void> {
    const chart = await requireSizeChart(this.charts, command.sizeChartId);
    const before = chart.codes.join(", ");
    if (!chart.reorder(command.codes)) {
      return;
    }
    await saveSizeChart(
      { charts: this.charts, journal: this.journal, uow: this.uow },
      chart,
      SIZE_CHART_FACTS.sizesReordered,
      {
        from: before,
        to: chart.codes.join(", "),
      },
    );
  }
}
