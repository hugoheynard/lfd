import type { JournalFactType } from "@lfd/backoffice-contracts/journal-facts";

import type { UnitOfWork } from "../../../../../platform/database/unit-of-work.js";
import type { Journal } from "../../../../../platform/journal/journal.js";
import type { SizeChart } from "../domain/entities/size-chart.js";
import { SizeChartNotFoundError } from "../domain/errors/size-chart-errors.js";
import type { SizeChartRepository } from "../domain/ports/size-chart.repository.js";
import { SIZE_CHART_SUBJECT } from "../domain/size-chart-facts.js";

/**
 * Ce que partagent les gestes de la grille : la charger ou dire qu'elle
 * n'existe pas, et l'enregistrer avec son fait.
 */

/** La grille, ou 404 — une grille supprimée n'existe plus pour aucun geste. */
export async function requireSizeChart(
  charts: SizeChartRepository,
  id: string,
): Promise<SizeChart> {
  const chart = await charts.load(id);
  if (chart === null || chart.status === "deleted") {
    throw new SizeChartNotFoundError(id);
  }
  return chart;
}

/** Les ports qu'un geste de la grille traverse pour écrire. */
export interface SizeChartWriting {
  readonly charts: SizeChartRepository;
  readonly journal: Journal;
  readonly uow: UnitOfWork;
}

/**
 * Enregistre la grille et inscrit son fait **dans la même transaction** : une
 * panne du journal annule le geste (`plan-catalogue.md`, § 6.1). Le fait cite
 * la grille par son nom français, figé à l'écriture.
 */
export async function saveSizeChart(
  writing: SizeChartWriting,
  chart: SizeChart,
  type: JournalFactType,
  details: Record<string, unknown> = {},
): Promise<void> {
  await writing.uow.run(async () => {
    await writing.charts.save(chart);
    await writing.journal.append({
      type,
      subjectType: SIZE_CHART_SUBJECT,
      subjectId: chart.id,
      payload: { subjectLabel: chart.name.fr, ...details },
    });
  });
}
