import { ArrestSetting } from "../../__tests__/plan-arrest-setting-doubles.js";
import { DayResupplies } from "../../../../channels/commerce/__tests__/day-resupplies-doubles.js";
import {
  orderLine,
  producibleOrder,
} from "../../../../channels/commerce/__tests__/producible-order.fixture.js";
import { localToInstant } from "@lfd/contracts";

import { FixedClock } from "../../../../../platform/time/fixed-clock.js";
import {
  StaffNotifier,
  type StaffNotice,
} from "../../../../../staff/notifications/domain/ports/staff-notifier.js";
import {
  DayOrdersReader,
  type ProducibleOrder,
} from "../../../../channels/commerce/day-orders.reader.js";
import { ProductionDayEmptyError } from "../../../../day/index.js";
import {
  AutoCloseAttempts,
  type AutoCloseOutcome,
} from "../../../domain/ports/auto-close-attempts.js";
import { AutoCloseRoundReader } from "../../../domain/ports/auto-close-round.reader.js";
import { AutomaticDayCloser } from "../../../domain/ports/automatic-day-closer.js";
import type { AttemptTrace } from "../../../domain/services/auto-close-round.js";
import type { OrderCutoffRule } from "../../../../day/index.js";
import { ServiceDay } from "../../../../day/index.js";
import { ClosedDaysTable, SettingsReader, stopRulesOf } from "../../__tests__/settings-doubles.js";
import {
  CutoffRules,
  ResupplyTime,
} from "../../../../channels/commerce/__tests__/order-cutoff-doubles.js";
import { PlanArrestBell } from "../../services/plan-arrest-bell.js";
import { RunAutoCloseRoundHandler } from "../run-auto-close-round.handler.js";

/**
 * **Le tour de l'arrêt du plan, monté sur ses doublés** — partagé par la spec
 * du mode automatique et celle du mode manuel.
 */

/** Un mardi de la maison : les dates sont le SUJET, comparées à une horloge fixée. */
export const TODAY = "2026-10-06";
export const TOMORROW = "2026-10-07";

export function at(time: string, day = TODAY): Date {
  const instant = localToInstant(day, time);
  if (instant === null) {
    throw new TypeError(`heure locale inexistante : ${day} ${time}`);
  }
  return instant;
}

export function order(orderId: string): ProducibleOrder {
  return producibleOrder(orderId, {
    reference: orderId,
    lines: [orderLine("VIE-001", 4, "Croissant")],
  });
}

/** Le fournil doublé : les journées arrêtées et la trace des tentatives, ensemble. */
class Fournil extends AutoCloseRoundReader {
  readonly closedPlans = new Set<string>();
  readonly attempts = new Map<string, AutoCloseOutcome>();
  readonly attemptedAt = new Map<string, Date>();
  readonly reopenedAt = new Map<string, Date>();

  lastReopenedAt(day: ServiceDay): Promise<Date | null> {
    return Promise.resolve(this.reopenedAt.get(day.value) ?? null);
  }

  isPlanClosed(day: ServiceDay): Promise<boolean> {
    return Promise.resolve(this.closedPlans.has(day.value));
  }

  attemptOf(day: ServiceDay): Promise<AttemptTrace | null> {
    const outcome = this.attempts.get(day.value);
    const attemptedAt = this.attemptedAt.get(day.value);
    return Promise.resolve(
      outcome === undefined || attemptedAt === undefined ? null : { outcome, attemptedAt },
    );
  }
}

class Attempts extends AutoCloseAttempts {
  readonly failures = new Map<string, string | null>();
  /** Vrai : une autre instance a pris la tentative entre la lecture et l'insertion. */
  lost = false;

  constructor(private readonly fournil: Fournil) {
    super();
  }

  claim(day: ServiceDay, at: Date): Promise<boolean> {
    if (this.lost || this.fournil.attempts.has(day.value)) {
      return Promise.resolve(false);
    }
    this.fournil.attempts.set(day.value, "pending");
    this.fournil.attemptedAt.set(day.value, at);
    return Promise.resolve(true);
  }

  reclaimEmpty(day: ServiceDay, before: Date, at: Date): Promise<boolean> {
    const taken = this.fournil.attemptedAt.get(day.value);
    if (
      this.fournil.attempts.get(day.value) !== "empty" ||
      taken === undefined ||
      taken >= before
    ) {
      return Promise.resolve(false);
    }
    this.fournil.attempts.set(day.value, "pending");
    this.fournil.attemptedAt.set(day.value, at);
    return Promise.resolve(true);
  }

  settle(
    day: ServiceDay,
    outcome: Exclude<AutoCloseOutcome, "pending">,
    failure: string | null,
  ): Promise<void> {
    // Une issue, une fois : comme le `WHERE outcome = 'pending'` de l'adaptateur.
    if (this.fournil.attempts.get(day.value) === "pending") {
      this.fournil.attempts.set(day.value, outcome);
      this.failures.set(day.value, failure);
    }
    return Promise.resolve();
  }
}

/** Le commerce doublé : les commandes productibles par journée, et le compte des questions. */
class Commerce extends DayOrdersReader {
  readonly orders = new Map<string, readonly ProducibleOrder[]>();
  readonly asked: string[] = [];

  producibleFor(day: ServiceDay): Promise<readonly ProducibleOrder[]> {
    this.asked.push(day.value);
    return Promise.resolve(this.orders.get(day.value) ?? []);
  }
}

/** La vraie clôture doublée : arrête si la journée porte des commandes ou des réassorts, refuse sinon. */
class Closer extends AutomaticDayCloser {
  readonly closed: string[] = [];
  failure: Error | null = null;

  constructor(
    private readonly fournil: Fournil,
    private readonly commerce: Commerce,
    private readonly resupplies: DayResupplies,
  ) {
    super();
  }

  close(day: ServiceDay): Promise<void> {
    if (this.failure !== null) {
      return Promise.reject(this.failure);
    }
    const orders = this.commerce.orders.get(day.value) ?? [];
    if (orders.length === 0 && this.resupplies.current.length === 0) {
      return Promise.reject(new ProductionDayEmptyError(day.value));
    }
    this.closed.push(day.value);
    this.fournil.closedPlans.add(day.value);
    return Promise.resolve();
  }
}

/** La cloche doublée : l'unicité de la clé d'idempotence, comme la vraie table. */
class Bell extends StaffNotifier {
  readonly notices: StaffNotice[] = [];

  notify(notices: readonly StaffNotice[]): Promise<void> {
    for (const notice of notices) {
      if (!this.notices.some((kept) => kept.idempotencyKey === notice.idempotencyKey)) {
        this.notices.push(notice);
      }
    }
    return Promise.resolve();
  }
}

/** L'heure limite générale du commerce : la veille à 21:00, sans rattrapage. */
export const EVE_AT_21: OrderCutoffRule = { daysBefore: 1, time: "21:00", graceMinutes: 0 };

export function subject(
  time: string,
  rule: OrderCutoffRule | null = EVE_AT_21,
  day = TODAY,
  resupplyTime: ResupplyTime = new ResupplyTime(),
  arrest: ArrestSetting = new ArrestSetting(),
) {
  const closedDays = new ClosedDaysTable();
  const fournil = new Fournil();
  const commerce = new Commerce();
  const resupplies = new DayResupplies();
  const closer = new Closer(fournil, commerce, resupplies);
  const bell = new Bell();
  const clock = new FixedClock(at(time, day));
  const attempts = new Attempts(fournil);
  const handler = new RunAutoCloseRoundHandler(
    clock,
    new SettingsReader(closedDays),
    fournil,
    attempts,
    commerce,
    closer,
    new PlanArrestBell(bell),
    stopRulesOf(new CutoffRules(rule === null ? [] : [rule]), resupplyTime),
    arrest,
    resupplies,
  );
  return {
    handler,
    fournil,
    commerce,
    resupplies,
    arrest,
    closer,
    bell,
    clock,
    closedDays,
    attempts,
  };
}
