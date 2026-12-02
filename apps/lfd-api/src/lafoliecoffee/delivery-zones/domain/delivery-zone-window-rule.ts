import { minutesOfDay, type Weekday } from "@lfd/contracts";

import {
  DeliveryZoneWindowBadgeEmptyError,
  DeliveryZoneWindowRangeError,
  DeliveryZoneWindowStepError,
} from "./delivery-zone-errors.js";

/**
 * L'ordre des jours d'une grille : la semaine française, du lundi au dimanche.
 * Une règle « tous les jours » passe avant toutes les autres.
 */
const WEEKDAY_RANK: Readonly<Record<Weekday, number>> = {
  mon: 1,
  tue: 2,
  wed: 3,
  thu: 4,
  fri: 5,
  sat: 6,
  sun: 7,
};

/** Le rang d'une règle « tous les jours », avant le lundi. */
const EVERYDAY_RANK = 0;

/** Ce qu'une règle porte, en primitives — la forme lue et écrite par l'adaptateur. */
export interface DeliveryZoneWindowRuleState {
  readonly weekday: Weekday | null;
  readonly startTime: string;
  readonly endTime: string;
  readonly slotMinutes: number;
  readonly badge: string | null;
}

/**
 * **Une règle de fenêtres de livraison d'une zone** — une plage homogène,
 * découpée à pas constant. Selon le mode de l'adresse, le découpage rend des
 * créneaux ou des échéances ({@link windowsOf}).
 *
 * Un value object : une règle n'a pas de cycle de vie, elle se remplace. Elle
 * porte les refus qui ne regardent qu'elle — la plage vide, le pas qui ne
 * divise pas la plage, le badge vide. Le chevauchement regarde l'ensemble et
 * appartient à {@link DeliveryZoneSchedule}. Aucune capacité (plan
 * `plan-fenetres-par-zone.md`, D4).
 */
export class DeliveryZoneWindowRule {
  private constructor(
    readonly weekday: Weekday | null,
    readonly startTime: string,
    readonly endTime: string,
    readonly slotMinutes: number,
    readonly badge: string | null,
  ) {}

  /**
   * @throws {DeliveryZoneWindowRangeError} la plage est vide ou à l'envers.
   * @throws {DeliveryZoneWindowStepError} le pas est nul, négatif, ou ne divise pas la plage.
   * @throws {DeliveryZoneWindowBadgeEmptyError} le badge est une chaîne vide.
   */
  static of(state: DeliveryZoneWindowRuleState): DeliveryZoneWindowRule {
    const start = minutesOfDay(state.startTime);
    const end = minutesOfDay(state.endTime);
    if (start >= end) {
      throw new DeliveryZoneWindowRangeError(state.startTime, state.endTime);
    }
    if (
      !Number.isInteger(state.slotMinutes) ||
      state.slotMinutes <= 0 ||
      (end - start) % state.slotMinutes !== 0
    ) {
      throw new DeliveryZoneWindowStepError(state.slotMinutes, state.startTime, state.endTime);
    }
    const badge = state.badge === null ? null : state.badge.trim();
    if (badge === "") {
      throw new DeliveryZoneWindowBadgeEmptyError();
    }
    return new DeliveryZoneWindowRule(
      state.weekday,
      state.startTime,
      state.endTime,
      state.slotMinutes,
      badge,
    );
  }

  get startMinutes(): number {
    return minutesOfDay(this.startTime);
  }

  get endMinutes(): number {
    return minutesOfDay(this.endTime);
  }

  /** La règle vaut-elle ce jour ? Une règle sans jour vaut tous les jours. */
  appliesOn(day: Weekday | null): boolean {
    // Sans jour choisi, seules les règles « tous les jours » valent.
    return this.weekday === null || this.weekday === day;
  }

  /** Cette règle et l'autre peuvent-elles viser le même jour ? */
  sharesDaysWith(other: DeliveryZoneWindowRule): boolean {
    return this.weekday === null || other.weekday === null || this.weekday === other.weekday;
  }

  /**
   * Les deux plages se recouvrent-elles d'au moins une minute ? Deux plages
   * bout à bout (`06:00–09:00` et `09:00–11:00`) ne se recouvrent pas.
   */
  overlapsHours(other: DeliveryZoneWindowRule): boolean {
    return this.startMinutes < other.endMinutes && other.startMinutes < this.endMinutes;
  }

  /**
   * L'ordre canonique d'une grille : « tous les jours » d'abord, puis du lundi
   * au dimanche, puis par heure de début. Dans une grille sans chevauchement,
   * deux règles n'ont jamais le même jour et le même début : l'ordre est total.
   */
  static compare(first: DeliveryZoneWindowRule, second: DeliveryZoneWindowRule): number {
    const byDay = rankOf(first.weekday) - rankOf(second.weekday);
    return byDay !== 0 ? byDay : first.startMinutes - second.startMinutes;
  }

  /** Même jour, mêmes bornes, même pas, même badge. */
  equals(other: DeliveryZoneWindowRule): boolean {
    return (
      this.weekday === other.weekday &&
      this.startTime === other.startTime &&
      this.endTime === other.endTime &&
      this.slotMinutes === other.slotMinutes &&
      this.badge === other.badge
    );
  }

  /** « mon 06:00–09:00 » — ce qu'un refus montre à l'opérateur. */
  label(): string {
    const day = this.weekday ?? "tous les jours";
    return `${day} ${this.startTime}–${this.endTime}`;
  }

  toPersistence(): DeliveryZoneWindowRuleState {
    return {
      weekday: this.weekday,
      startTime: this.startTime,
      endTime: this.endTime,
      slotMinutes: this.slotMinutes,
      badge: this.badge,
    };
  }
}

function rankOf(weekday: Weekday | null): number {
  return weekday === null ? EVERYDAY_RANK : WEEKDAY_RANK[weekday];
}
