import { DirectUnitOfWork } from "../../../../../../platform/database/__tests__/direct-unit-of-work.js";
import { FixedIdGenerator } from "../../../../../../platform/id/fixed-id-generator.js";
import { InMemoryGestureIntentLedger } from "../../../../../../platform/intent/__tests__/in-memory-gesture-intent.ledger.js";
import { OncePerIntent } from "../../../../../../platform/intent/once-per-intent.js";
import { RecordingJournal } from "../../../../../../platform/journal/__tests__/recording-journal.js";
import { FixedClock } from "../../../../../../platform/time/fixed-clock.js";
import { SizeChart } from "../../domain/entities/size-chart.js";
import type { SizeChartSnapshot } from "../../domain/entities/size-chart-snapshot.js";
import { SizeChartRepository } from "../../domain/ports/size-chart.repository.js";

/**
 * Dépôt en mémoire : il range l'instantané, et rend un agrégat NEUF à chaque
 * lecture — un handler qui muterait sans `save` ne verrait pas sa mutation
 * survivre, comme en base.
 */
export class InMemorySizeCharts extends SizeChartRepository {
  readonly rows = new Map<string, SizeChartSnapshot>();
  saves = 0;

  load(id: string): Promise<SizeChart | null> {
    const row = this.rows.get(id);
    return Promise.resolve(row === undefined ? null : SizeChart.rehydrate(row));
  }

  save(chart: SizeChart): Promise<void> {
    this.saves += 1;
    this.rows.set(chart.id, chart.toPersistence());
    return Promise.resolve();
  }

  /** Range une grille déclarée par le domaine, sans compter d'écriture. */
  seed(chart: SizeChart): void {
    this.rows.set(chart.id, chart.toPersistence());
  }
}

/** Une grille « Adulte » S, M, L, déclarée par le domaine. */
export function adultChart(id = "chart-1"): SizeChart {
  return SizeChart.declare({
    id,
    name: { fr: "Adulte" },
    sizes: [
      { id: `${id}-s`, code: "S" },
      { id: `${id}-m`, code: "M" },
      { id: `${id}-l`, code: "L" },
    ],
  });
}

/** Les ports d'un geste, doublés. */
export function sizeChartWorld(journalFailure: Error | null = null) {
  const charts = new InMemorySizeCharts();
  const journal = new RecordingJournal(journalFailure);
  const uow = new DirectUnitOfWork();
  const ids = new FixedIdGenerator("fs");
  const intents = new OncePerIntent(new InMemoryGestureIntentLedger(), new FixedClock(new Date(0)));
  return { charts, journal, uow, ids, intents };
}
