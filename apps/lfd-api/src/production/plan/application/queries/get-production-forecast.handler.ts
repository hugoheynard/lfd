import { instantToLocal } from "@lfd/contracts";
import { type ProductionForecastDay, type ProductionForecastView } from "@lfd/backoffice-contracts";
import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { Clock } from "../../../../platform/time/clock.js";
import { ExpectedProductionReader } from "../../../channels/commerce/expected-production.reader.js";
import { ExpectedResuppliesReader } from "../../../channels/commerce/expected-resupplies.reader.js";
import { ExpectedPlannedReader } from "../../../channels/commerce/expected-planned.reader.js";
import {
  AutoCloseAttemptLog,
  type DatedAttemptTrace,
} from "../../domain/ports/auto-close-attempt-log.js";
import { ProductionPlanReader } from "../../domain/ports/production-plan.reader.js";
import { ProductionDisplaySettings } from "../../../shared/print/index.js";
import { ProductionDisplaySettingsReader } from "../../../shared/print/index.js";
import { ProductionSettingsReader } from "../../domain/ports/production-settings.reader.js";
import { forecastDayState, type HouseMoment } from "../../domain/services/forecast-day-state.js";
import { type OrderCutoffRule, planStopsAt } from "../../../day/index.js";
import { PlanStopRules } from "../services/plan-stop-rules.js";
import { forecastMatrix } from "../../domain/services/production-forecast.js";
import {
  type PlannedForecastColumn,
  withPlannedLayer,
} from "../../domain/services/forecast-planned-layer.js";
import { ServiceRange } from "../../../day/index.js";
import { GetProductionForecastQuery } from "./get-production-forecast.query.js";

/**
 * **Le mur qui arrive**, servi en une lecture.
 *
 * Le handler ne calcule rien : il lit deux sources, les passe à la fonction pure
 * qui porte la règle d'arbitrage, et traduit. C'est ce qui rend la règle — « le
 * plan arrêté l'emporte sur la demande attendue » — testable sans Nest, sans
 * base, et sans doubler quoi que ce soit.
 *
 * ⚠️ **Les deux lectures partent ensemble.** Elles ne se conditionnent pas l'une
 * l'autre : savoir quelles journées sont arrêtées ne change pas ce qu'on demande
 * au commerce, c'est la matrice qui écarte ce qu'elle ne doit pas empiler. Les
 * enchaîner doublerait la latence d'un écran qu'on ouvre en levant les yeux.
 *
 * L'état de chaque colonne (plan `arret-du-plan.md`, §5, lot A3) se dit
 * ici, à l'heure du `Clock`, avec l'heure limite générale (lue au commerce),
 * les jours fermés et les tentatives automatiques lus en même temps que le
 * reste. Chaque colonne porte l'instant où son plan s'arrête tout seul.
 *
 * Depuis le lot R3d (2026-10-21), il lit aussi les réassorts pour demain —
 * figés au fournil pour une journée close, envoyés au commerce pour une
 * journée ouverte — que la matrice compte à part des commandes.
 *
 * Il lit enfin les brouillons du planificateur des pros (`ExpectedPlannedReader`),
 * posés en couche à part sur la matrice déjà calculée : ils n'entrent ni dans
 * les totaux, ni dans le pic, ni dans l'état d'une colonne.
 *
 * Il n'écrit rien, pas même un compteur — §4.
 */
@QueryHandler(GetProductionForecastQuery)
export class GetProductionForecastHandler implements IQueryHandler<
  GetProductionForecastQuery,
  ProductionForecastView
> {
  constructor(
    private readonly plan: ProductionPlanReader,
    private readonly expected: ExpectedProductionReader,
    private readonly clock: Clock,
    private readonly settings: ProductionSettingsReader,
    private readonly attempts: AutoCloseAttemptLog,
    private readonly stopRules: PlanStopRules,
    private readonly resupplies: ExpectedResuppliesReader,
    private readonly display: ProductionDisplaySettingsReader,
    private readonly planned: ExpectedPlannedReader,
  ) {}

  async execute(query: GetProductionForecastQuery): Promise<ProductionForecastView> {
    const range = ServiceRange.of(query.from, query.to);
    const [arrested, expected, rules, closedDays, attempts, frozen, sent, display, drafts] =
      await Promise.all([
        this.plan.arrestedBetween(range),
        this.expected.expectedBetween(range),
        this.stopRules.rules(),
        this.settings.closedDaysFrom(range.from.value),
        this.attempts.between(range),
        this.plan.arrestedResuppliesBetween(range),
        this.resupplies.expectedBetween(range),
        this.display.current(),
        this.planned.plannedBetween(range),
      ]);
    const matrix = withPlannedLayer(
      forecastMatrix(range, arrested, expected, { arrested: frozen, expected: sent }),
      drafts,
    );
    const now = this.clock.now();
    const local = instantToLocal(now);
    const moment: HouseMoment = { today: local.day, now };
    const closed = new Set(closedDays);
    return {
      days: matrix.columns.map((column) => withState(column, moment, rules, closed, attempts)),
      lines: matrix.rows,
      peakDate: matrix.peakDate,
      totalUnits: matrix.totalUnits,
      // Le rangement du fournil (2026-10-30) : la matrice et le dossier de l'écran le lisent ici.
      showSubcategories: (display ?? ProductionDisplaySettings.defaults()).showSubcategories,
    };
  }
}

function withState(
  column: PlannedForecastColumn,
  moment: HouseMoment,
  rules: readonly OrderCutoffRule[],
  closedDays: ReadonlySet<string>,
  attempts: readonly DatedAttemptTrace[],
): ProductionForecastDay {
  const closesAt = planStopsAt(rules, column.date);
  const state = forecastDayState(
    {
      date: column.date,
      planClosed: column.closed,
      orderCount: column.orderCount,
      isClosedDay: closedDays.has(column.date),
      attempt: attempts.find((attempt) => attempt.day === column.date) ?? null,
      closesAt,
    },
    moment,
  );
  return { ...column, state, closesAt: closesAt?.toISOString() ?? null };
}
