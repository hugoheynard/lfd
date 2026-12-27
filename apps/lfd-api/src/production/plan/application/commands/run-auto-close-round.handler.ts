import { addDays, instantToLocal } from "@lfd/contracts";
import { Logger } from "@nestjs/common";
import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { Clock } from "../../../../platform/time/clock.js";
import { DayOrdersReader } from "../../../channels/commerce/day-orders.reader.js";
import { DayResuppliesReader } from "../../../channels/commerce/day-resupplies.reader.js";
import { ProductionDayEmptyError } from "../../../day/index.js";
import { AutoCloseAttempts } from "../../domain/ports/auto-close-attempts.js";
import { AutoCloseRoundReader } from "../../domain/ports/auto-close-round.reader.js";
import { AutomaticDayCloser } from "../../domain/ports/automatic-day-closer.js";
import { ProductionSettingsReader } from "../../domain/ports/production-settings.reader.js";
import type { PlanArrestSetting } from "../../domain/entities/plan-arrest-setting.js";
import { PlanArrestSettingReader } from "../../domain/ports/plan-arrest-setting.reader.js";
import {
  closeDue,
  type CloseStep,
  closeStep,
  closesOnItsOwnDay,
  type PendingDayState,
  todayNeedsCatchUp,
} from "../../domain/services/auto-close-round.js";
import { manualCloseStep, planFallbackAt } from "../../domain/services/manual-arrest.js";
import { type OrderCutoffRule, planStopsAt } from "../../../day/index.js";
import { PlanStopRules } from "../services/plan-stop-rules.js";
import { ServiceDay } from "../../../day/index.js";
import { PlanArrestBell } from "../services/plan-arrest-bell.js";
import {
  RunAutoCloseRoundCommand,
  type AutoCloseRoundOutcome,
  type AutoCloseRoundReport,
} from "./run-auto-close-round.command.js";

/**
 * **Le tour de l'arrêt du plan** (plan `arret-du-plan.md`, §3, §4, B2,
 * S4, S7, S8, lot A2), à l'heure de la maison.
 *
 * **En automatique**, pour le LENDEMAIN : passé la fin du rattrapage de la
 * règle générale pour lui, UNE tentative par journée — la vraie clôture,
 * balayage compris — dont la trace est prise en base avant d'agir ; rien un
 * jour fermé, rien sans heure limite posée. Pour AUJOURD'HUI : la même
 * tentative quand son arrêt tombe aujourd'hui même (une limite « le jour
 * même », un rattrapage qui passe minuit) ; sinon jamais d'arrêt, une alerte
 * de rattrapage s'il porte des commandes sans plan arrêté.
 *
 * **En manuel**, pour demain comme pour aujourd'hui : à l'heure, une cloche
 * (« le plan attend d'être arrêté ») et aucune trace, pour qu'un retour en
 * automatique arrête encore ; à l'heure du secours, la tentative ordinaire,
 * qui reprend une tentative restée vide avant lui. L'alerte du plan
 * d'aujourd'hui se tait tant que le secours est à venir.
 *
 * Un mode manuel posé après l'heure du secours ne le fait pas sonner pour cette
 * journée : une alerte demande d'arrêter à la main.
 *
 * Une journée rouverte n'est jamais reprise, dans aucun des deux modes.
 *
 * Une tentative restée `pending` plus de quinze minutes (processus mort entre
 * la prise et l'issue) n'est pas retentée non plus : une alerte dédiée part,
 * une fois par journée (Q8).
 *
 * ## Une tentative, pas une boucle
 *
 * Une clôture qui casse (autre chose que « vide ») n'est PAS retentée au tour
 * suivant : la trace dit `failed` et son message, et l'alerte « pas arrêté »
 * part aux personnes qui peuvent l'arrêter. Retenter toutes les cinq minutes
 * rebalaierait les règlements chez Stripe sur une panne qui ne guérit pas
 * seule ; le geste manuel reste ouvert (l'heure est passée) et la journée
 * reste dans la bande.
 *
 * @sans-journal geste machine ; l'arrêt qu'il déclenche se journalise lui-même
 * (`production_day.closed`, `automatic: true`), et la trace des tentatives est la sienne.
 */
@CommandHandler(RunAutoCloseRoundCommand)
export class RunAutoCloseRoundHandler implements ICommandHandler<
  RunAutoCloseRoundCommand,
  AutoCloseRoundReport
> {
  private readonly logger = new Logger(RunAutoCloseRoundHandler.name);

  constructor(
    private readonly clock: Clock,
    private readonly settings: ProductionSettingsReader,
    private readonly days: AutoCloseRoundReader,
    private readonly attempts: AutoCloseAttempts,
    private readonly orders: DayOrdersReader,
    private readonly closer: AutomaticDayCloser,
    private readonly bell: PlanArrestBell,
    private readonly stopRules: PlanStopRules,
    private readonly arrest: PlanArrestSettingReader,
    private readonly resupplies: DayResuppliesReader,
  ) {}

  async execute(): Promise<AutoCloseRoundReport> {
    const now = this.clock.now();
    const local = instantToLocal(now);
    const today = ServiceDay.of(local.day);
    const tomorrow = ServiceDay.of(addDays(local.day, 1));
    // La plus tardive de l'heure limite générale (rattrapage compris) et de
    // l'heure du réassort (lot R3a, 2026-10-21).
    const rules = await this.stopRules.rules();
    const setting = await this.arrest.current();
    const outcome = await this.forDay(stopOf(tomorrow, rules, setting), now);
    const stop = stopOf(today, rules, setting);
    const automatic = stop.fallbackAt === null;
    // En manuel, aujourd'hui passe toujours par le tour : un secours posé à
    // 23:58 la veille se joue au premier passage d'après minuit.
    const todayOutcome =
      automatic && !closesOnItsOwnDay(stop.closesAt, today.value)
        ? "nothing"
        : await this.forDay(stop, now);
    const todayOverdue =
      todayOutcome === "nothing" &&
      stoppedBeforeToday(stop, today, now) &&
      (await this.catchUp(today, now));
    return { tomorrow: tomorrow.value, outcome, todayOutcome, todayOverdue };
  }

  private async forDay(stop: DayStop, now: Date): Promise<AutoCloseRoundOutcome> {
    const { day, closesAt, fallbackAt, armed } = stop;
    const state: PendingDayState = {
      isClosedDay: (await this.settings.closedDaysFrom(day.value)).includes(day.value),
      isPlanClosed: await this.days.isPlanClosed(day),
      attempt: await this.days.attemptOf(day),
      reopenedAt: await this.days.lastReopenedAt(day),
    };
    return fallbackAt === null
      ? this.automaticRound(day, closeStep(closesAt, now, state), now)
      : this.manualRound({ day, closesAt, fallbackAt, armed }, state, now);
  }

  private async automaticRound(
    day: ServiceDay,
    step: CloseStep,
    now: Date,
  ): Promise<AutoCloseRoundOutcome> {
    switch (step) {
      case "nothing":
        return "nothing";
      case "attempt_close":
        return this.attempt(day, now);
      case "alert_stalled":
        await this.bell.autoCloseStalled(day, now);
        return "stalled";
    }
  }

  private async manualRound(
    stop: ManualDayStop,
    state: PendingDayState,
    now: Date,
  ): Promise<AutoCloseRoundOutcome> {
    const { day, fallbackAt } = stop;
    const step = manualCloseStep(stop.closesAt, fallbackAt, now, state);
    switch (step) {
      case "nothing":
        return "nothing";
      case "alert_stalled":
        await this.bell.autoCloseStalled(day, now);
        return "stalled";
      case "attempt_fallback":
        return stop.armed
          ? this.attemptFallback(day, fallbackAt, now)
          : this.alertUnarmed(day, now);
      case "alert_awaiting":
        return this.alertAwaiting(day, fallbackAt, now);
      case "alert_reopened":
        return state.reopenedAt === null
          ? "nothing"
          : this.alertReopened(day, state.reopenedAt, now);
    }
  }

  private async alertAwaiting(
    day: ServiceDay,
    fallbackAt: Date,
    now: Date,
  ): Promise<AutoCloseRoundOutcome> {
    if (!(await this.hasSomethingToArrest(day))) {
      return "nothing";
    }
    await this.bell.awaitingArrest(day, fallbackAt, now);
    return "awaiting";
  }

  private async alertReopened(
    day: ServiceDay,
    reopenedAt: Date,
    now: Date,
  ): Promise<AutoCloseRoundOutcome> {
    if (!(await this.hasSomethingToArrest(day))) {
      return "nothing";
    }
    await this.bell.reopenedNotArrested(day, reopenedAt, now);
    return "reopened";
  }

  private async alertUnarmed(day: ServiceDay, now: Date): Promise<AutoCloseRoundOutcome> {
    if (!(await this.hasSomethingToArrest(day))) {
      return "nothing";
    }
    await this.bell.fallbackMissed(day, now);
    return "unarmed";
  }

  /** Des commandes, ou des réassorts seuls : l'arrêt accepte les deux. */
  private async hasSomethingToArrest(day: ServiceDay): Promise<boolean> {
    return (
      (await this.orders.producibleFor(day)).length > 0 ||
      (await this.resupplies.placedFor(day)).length > 0
    );
  }

  /** Le secours : la tentative de la journée, ou celle restée vide avant lui. */
  private async attemptFallback(
    day: ServiceDay,
    fallbackAt: Date,
    now: Date,
  ): Promise<AutoCloseRoundOutcome> {
    const claimed =
      (await this.attempts.claim(day, now)) ||
      (await this.attempts.reclaimEmpty(day, fallbackAt, now));
    const outcome = claimed ? await this.closeClaimed(day, now) : "nothing";
    if (outcome === "closed") {
      await this.bell.fallbackArrested(day, now);
    }
    return outcome;
  }

  /** La trace d'abord : c'est l'insertion qui décide qui tente (B2). */
  private async attempt(day: ServiceDay, now: Date): Promise<AutoCloseRoundOutcome> {
    if (!(await this.attempts.claim(day, now))) {
      return "nothing";
    }
    return this.closeClaimed(day, now);
  }

  private async closeClaimed(day: ServiceDay, now: Date): Promise<AutoCloseRoundOutcome> {
    try {
      await this.closer.close(day);
    } catch (error) {
      return this.afterRefusal(day, now, error);
    }
    await this.attempts.settle(day, "closed", null, now);
    return "closed";
  }

  private async afterRefusal(
    day: ServiceDay,
    now: Date,
    error: unknown,
  ): Promise<AutoCloseRoundOutcome> {
    if (error instanceof ProductionDayEmptyError) {
      await this.attempts.settle(day, "empty", null, now);
      await this.bell.nothingToArrest(day, now);
      return "empty";
    }
    const message = error instanceof Error ? error.message : String(error);
    this.logger.error({ message: "auto_close_failed", serviceDay: day.value, error: message });
    await this.attempts.settle(day, "failed", message, now);
    await this.bell.notArrested(day, now, message);
    return "failed";
  }

  /** S4 : un plan d'aujourd'hui dont l'arrêt était hier n'est pas arrêté d'office — on prévient. */
  private async catchUp(today: ServiceDay, now: Date): Promise<boolean> {
    if (await this.days.isPlanClosed(today)) {
      return false;
    }
    const overdue = todayNeedsCatchUp(false, (await this.orders.producibleFor(today)).length);
    if (overdue) {
      await this.bell.todayNotArrested(today, now);
    }
    return overdue;
  }
}

/** L'arrêt d'une journée : son heure, et celle du secours en mode manuel. */
interface DayStop {
  readonly day: ServiceDay;
  readonly closesAt: Date | null;
  /** `null` : mode automatique, ou aucune heure n'arrête le plan. */
  readonly fallbackAt: Date | null;
  /** Le secours était-il réglé quand son heure a sonné ? (`isArmedFor`) */
  readonly armed: boolean;
}

/** La même, en mode manuel : le secours a son heure. */
interface ManualDayStop extends DayStop {
  readonly fallbackAt: Date;
}

function stopOf(
  day: ServiceDay,
  rules: readonly OrderCutoffRule[],
  setting: PlanArrestSetting | null,
): DayStop {
  const fallback = setting?.fallback ?? null;
  const closesAt = planStopsAt(rules, day.value);
  const fallbackAt = fallback === null ? null : planFallbackAt(fallback, day.value, closesAt);
  const armed = fallbackAt !== null && setting !== null && setting.isArmedFor(fallbackAt);
  return { day, closesAt, fallbackAt, armed };
}

/** Ce qui devait arrêter le plan d'aujourd'hui — l'heure, ou le secours — tombait-il avant ? */
function stoppedBeforeToday(stop: DayStop, today: ServiceDay, now: Date): boolean {
  const { closesAt, fallbackAt } = stop;
  return fallbackAt === null
    ? !closesOnItsOwnDay(closesAt, today.value)
    : closeDue(fallbackAt, now) && !closesOnItsOwnDay(fallbackAt, today.value);
}
