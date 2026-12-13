import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../../platform/database/unit-of-work.js";
import { Journal } from "../../../../../platform/journal/journal.js";
import type { LocalizedInput } from "../../../shared/domain/localized-text.js";
import { SizeChartRepository } from "../domain/ports/size-chart.repository.js";
import { SIZE_CHART_FACTS } from "../domain/size-chart-facts.js";
import { Measurement } from "../domain/value-objects/measurement.js";
import { requireSizeChart, saveSizeChart } from "./size-chart-support.js";

export interface MeasurementInput {
  readonly name: LocalizedInput;
  readonly minMm: number;
  /** Absent : une valeur exacte. */
  readonly maxMm?: number | undefined;
}

export class SetSizeMeasurementsCommand {
  constructor(
    readonly sizeChartId: string,
    readonly code: string,
    readonly measurements: readonly MeasurementInput[],
  ) {}
}

/**
 * Remplace le guide des mesures d'une taille — en entier : l'écran envoie la
 * liste qu'il montre, et une liste vide efface le guide. Rejouée, la même
 * liste ne change rien et ne journalise rien.
 */
@CommandHandler(SetSizeMeasurementsCommand)
export class SetSizeMeasurementsHandler implements ICommandHandler<
  SetSizeMeasurementsCommand,
  void
> {
  constructor(
    private readonly charts: SizeChartRepository,
    private readonly journal: Journal,
    private readonly uow: UnitOfWork,
  ) {}

  async execute(command: SetSizeMeasurementsCommand): Promise<void> {
    const chart = await requireSizeChart(this.charts, command.sizeChartId);
    const measurements = command.measurements.map((m) => Measurement.of(m.name, m.minMm, m.maxMm));
    if (!chart.setMeasurements(command.code, measurements)) {
      return;
    }
    await saveSizeChart(
      { charts: this.charts, journal: this.journal, uow: this.uow },
      chart,
      SIZE_CHART_FACTS.measurementsSet,
      { code: command.code.trim(), count: measurements.length },
    );
  }
}
