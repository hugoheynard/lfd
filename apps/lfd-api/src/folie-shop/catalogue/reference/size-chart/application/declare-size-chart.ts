import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../../platform/database/unit-of-work.js";
import { IdGenerator } from "../../../../../platform/id/id-generator.js";
import { intentSubject } from "../../../../../platform/intent/intent-subject.js";
import {
  CREATED_ID_REPLAY,
  OncePerIntent,
} from "../../../../../platform/intent/once-per-intent.js";
import { Journal } from "../../../../../platform/journal/journal.js";
import type { LocalizedInput } from "../../../shared/domain/localized-text.js";
import { SizeChart } from "../domain/entities/size-chart.js";
import { SizeChartRepository } from "../domain/ports/size-chart.repository.js";
import { SIZE_CHART_FACTS, SIZE_CHART_SUBJECT } from "../domain/size-chart-facts.js";

export interface DeclareSizeChartPayload {
  readonly name: LocalizedInput;
  readonly sizes: readonly {
    readonly code: string;
    readonly label?: LocalizedInput | null | undefined;
  }[];
}

export class DeclareSizeChartCommand {
  constructor(
    readonly payload: DeclareSizeChartPayload,
    readonly staffUserId: string,
    readonly intentKey: string,
  ) {}
}

/**
 * Déclare une grille de tailles, et rend son identifiant.
 *
 * Une création frappe un identifiant neuf à chaque appel : elle n'est pas
 * idempotente par nature, et deux grilles du même nom sont permises (« Adulte »
 * pour deux marques). Le double clic est donc tenu par la clé d'intention,
 * scellée dans la transaction de l'écriture.
 */
@CommandHandler(DeclareSizeChartCommand)
export class DeclareSizeChartHandler implements ICommandHandler<DeclareSizeChartCommand, string> {
  constructor(
    private readonly charts: SizeChartRepository,
    private readonly journal: Journal,
    private readonly uow: UnitOfWork,
    private readonly ids: IdGenerator,
    private readonly intents: OncePerIntent,
  ) {}

  execute(command: DeclareSizeChartCommand): Promise<string> {
    return this.intents.runSealed(
      {
        actorId: command.staffUserId,
        key: command.intentKey,
        gesture: "folie-shop.size-chart.declare",
        subject: intentSubject("folie-shop-size-chart", command.payload),
      },
      CREATED_ID_REPLAY,
      (seal) => this.declare(command.payload, seal),
    );
  }

  private async declare(
    payload: DeclareSizeChartPayload,
    seal: (id: string) => Promise<void>,
  ): Promise<string> {
    const chart = SizeChart.declare({
      id: this.ids.next(),
      name: payload.name,
      sizes: payload.sizes.map((size) => ({ id: this.ids.next(), ...size })),
    });
    await this.uow.run(async () => {
      await this.charts.save(chart);
      await this.journal.append({
        type: SIZE_CHART_FACTS.declared,
        subjectType: SIZE_CHART_SUBJECT,
        subjectId: chart.id,
        payload: { subjectLabel: chart.name.fr, count: chart.sizes.length },
      });
      await seal(chart.id);
    });
    return chart.id;
  }
}
