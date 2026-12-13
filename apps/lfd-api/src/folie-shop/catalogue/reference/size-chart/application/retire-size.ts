import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../../platform/database/unit-of-work.js";
import { Journal } from "../../../../../platform/journal/journal.js";

import { SizeChartRepository } from "../domain/ports/size-chart.repository.js";
import { SIZE_CHART_FACTS } from "../domain/size-chart-facts.js";
import { requireSizeChart, saveSizeChart } from "./size-chart-support.js";

export class RetireSizeCommand {
  constructor(
    readonly sizeChartId: string,
    readonly code: string,
  ) {}
}

/**
 * Retire une taille : elle reste dans la grille et sur les déclinaisons qui
 * l'utilisent, mais n'est plus proposée aux nouvelles. Jamais supprimée.
 */
@CommandHandler(RetireSizeCommand)
export class RetireSizeHandler implements ICommandHandler<RetireSizeCommand, void> {
  constructor(
    private readonly charts: SizeChartRepository,
    private readonly journal: Journal,
    private readonly uow: UnitOfWork,
  ) {}

  async execute(command: RetireSizeCommand): Promise<void> {
    const chart = await requireSizeChart(this.charts, command.sizeChartId);
    if (!chart.retireSize(command.code)) {
      return;
    }
    await saveSizeChart(
      { charts: this.charts, journal: this.journal, uow: this.uow },
      chart,
      SIZE_CHART_FACTS.sizeRetired,
      { code: command.code.trim() },
    );
  }
}
