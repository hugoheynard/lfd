import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../../platform/database/unit-of-work.js";
import { Journal } from "../../../../../platform/journal/journal.js";
import type { LocalizedInput } from "../../../shared/domain/localized-text.js";
import { SizeChartRepository } from "../domain/ports/size-chart.repository.js";
import { SIZE_CHART_FACTS } from "../domain/size-chart-facts.js";
import { requireSizeChart, saveSizeChart } from "./size-chart-support.js";

export class RenameSizeChartCommand {
  constructor(
    readonly sizeChartId: string,
    readonly name: LocalizedInput,
  ) {}
}

/**
 * Renomme la grille. Un nom identique n'est pas un fait : rien ne s'écrit.
 */
@CommandHandler(RenameSizeChartCommand)
export class RenameSizeChartHandler implements ICommandHandler<RenameSizeChartCommand, void> {
  constructor(
    private readonly charts: SizeChartRepository,
    private readonly journal: Journal,
    private readonly uow: UnitOfWork,
  ) {}

  async execute(command: RenameSizeChartCommand): Promise<void> {
    const chart = await requireSizeChart(this.charts, command.sizeChartId);
    const before = chart.name.fr;
    if (!chart.rename(command.name)) {
      return;
    }
    await saveSizeChart(
      { charts: this.charts, journal: this.journal, uow: this.uow },
      chart,
      SIZE_CHART_FACTS.renamed,
      { from: before, to: chart.name.fr },
    );
  }
}
