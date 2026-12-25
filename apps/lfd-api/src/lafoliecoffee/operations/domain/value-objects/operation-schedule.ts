import { instantToLocal } from "@lfd/contracts";

import {
  InvalidOperationInstantError,
  InvalidOperationScheduleError,
} from "../errors/operation-errors.js";
import { CalendarDay } from "./calendar-day.js";

/** Les cinq dates telles qu'on les donne à l'agrégat — jours encore bruts. */
export interface OperationScheduleInput {
  readonly announceFrom: Date;
  readonly orderFrom: Date | null;
  /** `null`, avec `pickupUntil` : une opération sans fin. */
  readonly orderUntil: Date | null;
  readonly pickupFrom: string;
  readonly pickupUntil: string | null;
}

/** La fin d'une opération : la clôture des commandes et le dernier retrait, ensemble. */
interface OperationEnd {
  readonly orderUntil: Date;
  readonly pickupUntil: CalendarDay;
}

/** Où en est une opération à un instant donné (D2). */
export type OperationState = "preparing" | "announced" | "open" | "closed" | "ended";

/**
 * **Les cinq dates d'une opération** (D2), et l'ordre qui les tient ensemble :
 *
 * `announceFrom ≤ orderFrom < orderUntil ≤ fin(pickupUntil)`, `pickupFrom ≤ pickupUntil`.
 *
 * **Sans fin** (Hugo, 2026-12-25), elle n'a ni clôture ni dernier retrait : elle
 * reste ouverte jusqu'à ce que l'équipe lui donne une fin, la masque ou
 * l'archive. Les deux dates vont ensemble — l'une sans l'autre ne dirait pas
 * quand l'opération s'éteint, et la classe ne sait pas la porter.
 *
 * Repris de `pim/operations` : un seul value object pour les cinq, parce que
 * leur validité ne se juge qu'à cinq. `fin(jour)` passe par `localToInstant`
 * (heure de Paris), jamais par un `T00:00Z` (`lint:business-day`).
 *
 * L'état (annoncée, ouverte, close…) se calcule ici depuis le lot 3, pour
 * l'écran « Opérations » ; la boutique garde le sien (`operation-access.ts`),
 * qui lit les mêmes bornes.
 */
export class OperationSchedule {
  private constructor(
    readonly announceFrom: Date,
    readonly orderFrom: Date | null,
    readonly pickupFrom: CalendarDay,
    private readonly end: OperationEnd | null,
  ) {}

  /** @throws {InvalidOperationScheduleError} les dates se contredisent. */
  static of(input: OperationScheduleInput): OperationSchedule {
    ensureReadable(input.announceFrom, "l'annonce");
    if (input.orderFrom !== null) {
      ensureReadable(input.orderFrom, "l'ouverture des commandes");
    }
    const schedule = new OperationSchedule(
      input.announceFrom,
      input.orderFrom,
      CalendarDay.of(input.pickupFrom, "le premier jour de retrait"),
      endOf(input),
    );
    schedule.ensureOrdered();
    return schedule;
  }

  /** Quand la commande ouvre : `orderFrom`, sinon dès l'annonce. */
  get opensAt(): Date {
    return this.orderFrom ?? this.announceFrom;
  }

  /** La clôture des commandes, ou `null` : sans fin. */
  get orderUntil(): Date | null {
    return this.end?.orderUntil ?? null;
  }

  /** Le dernier jour de retrait, ou `null` : sans fin. */
  get pickupUntil(): CalendarDay | null {
    return this.end?.pickupUntil ?? null;
  }

  /** Quand tout s'éteint : minuit, heure de Paris, le lendemain du dernier retrait ; `null` sans fin. */
  get endsAt(): Date | null {
    return this.pickupUntil?.end() ?? null;
  }

  /**
   * L'état à `now` : avant l'annonce, annoncée, commandes ouvertes, closes
   * (retraits à venir), finie — bornes fermées à gauche, ouvertes à droite.
   */
  stateAt(now: Date): OperationState {
    const at = now.getTime();
    if (at < this.announceFrom.getTime()) {
      return "preparing";
    }
    if (at < this.opensAt.getTime()) {
      return "announced";
    }
    if (this.end === null || at < this.end.orderUntil.getTime()) {
      return "open";
    }
    return at < this.end.pickupUntil.end().getTime() ? "closed" : "ended";
  }

  private ensureOrdered(): void {
    if (this.announceFrom.getTime() > this.opensAt.getTime()) {
      throw InvalidOperationScheduleError.announceAfterOrder(
        inParis(this.announceFrom),
        inParis(this.opensAt),
      );
    }
    if (this.end !== null) {
      this.ensureEndsAfterStart(this.end);
    }
  }

  private ensureEndsAfterStart({ orderUntil, pickupUntil }: OperationEnd): void {
    if (this.opensAt.getTime() >= orderUntil.getTime()) {
      throw InvalidOperationScheduleError.emptyOrderWindow(
        inParis(this.opensAt),
        inParis(orderUntil),
      );
    }
    if (this.pickupFrom.isAfter(pickupUntil)) {
      throw InvalidOperationScheduleError.pickupInverted(
        this.pickupFrom.toFrench(),
        pickupUntil.toFrench(),
      );
    }
    if (orderUntil.getTime() > pickupUntil.end().getTime()) {
      throw InvalidOperationScheduleError.orderAfterPickupEnd(
        inParis(orderUntil),
        pickupUntil.toFrench(),
      );
    }
  }
}

/** @throws {InvalidOperationScheduleError} une seule des deux dates de fin est donnée. */
function endOf(input: OperationScheduleInput): OperationEnd | null {
  const { orderUntil, pickupUntil } = input;
  if (orderUntil === null && pickupUntil === null) {
    return null;
  }
  if (orderUntil === null || pickupUntil === null) {
    throw InvalidOperationScheduleError.halfEnded();
  }
  ensureReadable(orderUntil, "la clôture des commandes");
  return { orderUntil, pickupUntil: CalendarDay.of(pickupUntil, "le dernier jour de retrait") };
}

function ensureReadable(instant: Date, field: string): void {
  if (Number.isNaN(instant.getTime())) {
    throw new InvalidOperationInstantError(field);
  }
}

/** `21/12/2026 à 12:00` — en heure de Paris, comme l'écran l'a saisi. */
function inParis(instant: Date): string {
  const local = instantToLocal(instant);
  const [year, month, day] = local.day.split("-");
  return `${day ?? ""}/${month ?? ""}/${year ?? ""} à ${local.time}`;
}
