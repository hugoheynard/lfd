import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../../platform/database/unit-of-work.js";
import { IdGenerator } from "../../../../../platform/id/id-generator.js";
import { Journal } from "../../../../../platform/journal/journal.js";
import type { LocalizedInput } from "../../../shared/domain/localized-text.js";
import { SizeChartRepository } from "../domain/ports/size-chart.repository.js";
import { SIZE_CHART_FACTS } from "../domain/size-chart-facts.js";
import { requireSizeChart, saveSizeChart } from "./size-chart-support.js";

export interface AddSizePayload {
  readonly code: string;
  readonly label?: LocalizedInput | null | undefined;
  /** Le code après lequel la ranger ; absent, à la fin. */
  readonly after?: string | undefined;
}

export class AddSizeCommand {
  constructor(
    readonly sizeChartId: string,
    readonly payload: AddSizePayload,
  ) {}
}

/**
 * Ajoute une taille à la grille. Un code déjà présent est refusé, même
 * retiré : une taille ne renaît pas, elle se restaure. Rejouée, la requête
 * bute donc sur son propre code (409) et n'écrit rien.
 */
@CommandHandler(AddSizeCommand)
export class AddSizeHandler implements ICommandHandler<AddSizeCommand, void> {
  constructor(
    private readonly charts: SizeChartRepository,
    private readonly journal: Journal,
    private readonly uow: UnitOfWork,
    private readonly ids: IdGenerator,
  ) {}

  async execute(command: AddSizeCommand): Promise<void> {
    const chart = await requireSizeChart(this.charts, command.sizeChartId);
    const { code, label, after } = command.payload;
    chart.addSize({ id: this.ids.next(), code, label }, after);
    await saveSizeChart(
      { charts: this.charts, journal: this.journal, uow: this.uow },
      chart,
      SIZE_CHART_FACTS.sizeAdded,
      { code: code.trim() },
    );
  }
}
