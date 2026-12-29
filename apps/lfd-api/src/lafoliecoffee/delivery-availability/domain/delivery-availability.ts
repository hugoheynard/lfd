import type { WindowMode } from "@lfd/contracts";
import type { DeliveryAvailabilityPatch } from "@lfd/backoffice-contracts";

import type { StaffTrace } from "../../account/domain/value-objects/staff-trace.js";
import { productionMargin } from "./production-margin.js";

/**
 * Le réglage sans sa trace : ce qu'une lecture rend et ce qu'un patch change —
 * les deux clientèles, et depuis le 2026-10-03 le mode créneau / échéance.
 */
export interface DeliveryOpening {
  readonly openToB2b: boolean;
  readonly openToB2c: boolean;
  /** L'équipe pour un particulier ; absent ou `null` : elle suit `openToB2c`. */
  readonly openToB2cStaff?: boolean | null | undefined;
  readonly windowMode: WindowMode;
  /**
   * Marges de production, en minutes (plan production par vagues, V0).
   * Facultatives au type : une lecture d'avant le 2026-10-04 ne les porte pas,
   * et l'absence vaut `null` — non réglée.
   */
  readonly deliveryMarginMinutes?: number | null | undefined;
  readonly pickupMarginMinutes?: number | null | undefined;
}

/**
 * **À qui la livraison est proposée**, tel qu'on l'écrit.
 *
 * Pas un agrégat : un réglage sans transition ni règle de refus (CLAUDE.md
 * §3.1). Ce que cette classe garantit est la TRACE — un réglage posé porte
 * toujours son instant et son auteur, et ne se construit qu'à partir de l'état
 * courant : un patch qui ne dit rien d'une clientèle la laisse telle quelle.
 *
 * Fermer aux deux est permis : c'est « on ne livre plus », et le retrait reste.
 */
export class DeliveryAvailability {
  private constructor(
    readonly openToB2b: boolean,
    readonly openToB2c: boolean,
    readonly openToB2cStaff: boolean | null,
    readonly windowMode: WindowMode,
    readonly deliveryMarginMinutes: number | null,
    readonly pickupMarginMinutes: number | null,
    readonly at: Date,
    readonly author: StaffTrace,
  ) {}

  /**
   * L'état courant, modifié par les seules clés présentes du patch. Une marge
   * à `null` dans le patch efface le réglage ; absente, elle reste telle quelle.
   *
   * @throws {InvalidProductionMarginError} une marge hors de la journée.
   */
  static pose(input: {
    readonly current: DeliveryOpening;
    readonly patch: DeliveryAvailabilityPatch;
    readonly at: Date;
    readonly author: StaffTrace;
  }): DeliveryAvailability {
    const { current, patch } = input;
    return new DeliveryAvailability(
      patch.openToB2b ?? current.openToB2b,
      patch.openToB2c ?? current.openToB2c,
      patch.openToB2cStaff === undefined ? (current.openToB2cStaff ?? null) : patch.openToB2cStaff,
      patch.windowMode ?? current.windowMode,
      productionMargin(
        "delivery",
        patch.deliveryMarginMinutes === undefined
          ? (current.deliveryMarginMinutes ?? null)
          : patch.deliveryMarginMinutes,
      ),
      productionMargin(
        "pickup",
        patch.pickupMarginMinutes === undefined
          ? (current.pickupMarginMinutes ?? null)
          : patch.pickupMarginMinutes,
      ),
      input.at,
      input.author,
    );
  }

  /**
   * Le réglage posé diffère-t-il de `current` ? Un patch rejoué, ou qui
   * redit l'état courant, ne change rien : ni écriture, ni fait, ni purge.
   */
  changes(current: DeliveryOpening): boolean {
    return (
      this.openToB2b !== current.openToB2b ||
      this.openToB2c !== current.openToB2c ||
      this.openToB2cStaff !== (current.openToB2cStaff ?? null) ||
      this.windowMode !== current.windowMode ||
      this.deliveryMarginMinutes !== (current.deliveryMarginMinutes ?? null) ||
      this.pickupMarginMinutes !== (current.pickupMarginMinutes ?? null)
    );
  }
}
