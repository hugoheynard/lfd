import {
  ClosedPlansReader,
  PlanAdmissionDesk,
  PlanAwaitingArrestReader,
  type PlanAdmission,
  type ServiceDay,
} from "../../../../../production/channels/commerce/index.js";
import { FixedClock } from "../../../../../platform/time/fixed-clock.js";
import {
  type SameDayCircuitSettings,
  SameDayOrderReader,
} from "../../../domain/ports/same-day-order.reader.js";
import { sameDayArticlesOver } from "../../../../order-cutoffs/application/__tests__/same-day-articles-doubles.js";
import { OrderPlanGate } from "../../services/order-plan-gate.service.js";

/**
 * Les journées dont le plan est arrêté, fixées par le test — aucune par défaut.
 * Note chaque question, pour vérifier qu'on a regardé la bonne journée.
 */
export class FixedClosedPlans extends ClosedPlansReader {
  readonly asked: { readonly from: string; readonly to: string }[] = [];

  constructor(private readonly closed: readonly string[] = []) {
    super();
  }

  closedBetween(from: string, to: string): Promise<readonly string[]> {
    this.asked.push({ from, to });
    return Promise.resolve(this.closed.filter((day) => from <= day && day <= to));
  }
}

/**
 * Le guichet d'admission doublé : il rend l'état que le test lui donne POUR
 * CHAQUE journée, et note dans l'ordre les journées qu'on lui a fait tenir —
 * c'est ce qui prouve que la passation prend la journée.
 */
export class RecordingAdmissionDesk extends PlanAdmissionDesk {
  readonly held: string[] = [];

  constructor(
    private readonly closed: readonly string[] = [],
    private readonly onAdmit: () => void = () => undefined,
  ) {
    super();
  }

  admit(day: ServiceDay): Promise<PlanAdmission> {
    this.held.push(day.value);
    this.onAdmit();
    return Promise.resolve(this.closed.includes(day.value) ? "closed" : "open");
  }
}

/**
 * Les journées dont le plan attend d'être arrêté à la main — aucune par défaut,
 * comme en mode automatique. Note chaque question.
 */
export class FixedAwaitingPlans extends PlanAwaitingArrestReader {
  readonly asked: string[] = [];

  constructor(private readonly awaiting: readonly string[] = []) {
    super();
  }

  awaitsManualArrest(day: string): Promise<boolean> {
    this.asked.push(day);
    return Promise.resolve(this.awaiting.includes(day));
  }
}

/**
 * Les réglages du jour même, fixés par le test. Un booléen ouvre (ou ferme)
 * aujourd'hui aux trois portes à la fois ; un objet règle chaque réglage.
 */
export class FixedSameDay extends SameDayOrderReader {
  private readonly value: SameDayCircuitSettings;

  constructor(value: boolean | Partial<SameDayCircuitSettings>) {
    super();
    const all = typeof value === "boolean" ? value : false;
    this.value = {
      sameDayPublicAllowed: all,
      sameDayProAllowed: all,
      sameDayProOnline: all,
      sameDayProWithoutCredit: "refuse",
      shelfHoldMinutes: 30,
      sameDayPublicSelection: null,
      ...(typeof value === "boolean" ? {} : value),
    };
  }

  settings(): Promise<SameDayCircuitSettings> {
    return Promise.resolve(this.value);
  }
}

/**
 * L'horloge des portes : le 1er janvier 2026 à midi, Paris. Les journées des
 * specs de passation (septembre 2026) sont après — elle n'est comparée qu'à
 * elles (exception étroite du CLAUDE.md §5).
 */
export const GATE_NOW = new Date("2026-01-01T11:00:00.000Z");

/** Une porte montée sur ces doubles ; le jour même fermé par défaut, comme en production. */
export function gateOf(
  plans: ClosedPlansReader = new FixedClosedPlans(),
  desk: PlanAdmissionDesk = new RecordingAdmissionDesk(),
  sameDayAllowed = false,
  awaiting: PlanAwaitingArrestReader = new FixedAwaitingPlans(),
): OrderPlanGate {
  return new OrderPlanGate(
    plans,
    desk,
    new FixedSameDay(sameDayAllowed),
    new FixedClock(GATE_NOW),
    sameDayArticlesOver(),
    awaiting,
  );
}

/** Aucune journée arrêtée : la porte du plan laisse tout passer. */
export function openPlanGate(): OrderPlanGate {
  return gateOf();
}
