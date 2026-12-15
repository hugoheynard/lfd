import { BusinessError, DomainError } from "../../../../../platform/shared/errors/app-error.js";

/**
 * Les refus des réservations du stock (`documentation/folie-shop/plan-stock.md`,
 * § 5.4). Chaque message nomme le cas et le geste de sortie : il remonte à
 * l'équipe ou à la boutique qui a demandé la réservation, sans le code sous
 * les yeux.
 */

/** Ce que l'équipe lit pour chaque état terminé. */
const ENDED_STATES: Readonly<Record<string, string>> = {
  consumed: "déjà consommée",
  released: "déjà relâchée",
  expired: "échue et relâchée",
};

export class InvalidReservationHolderError extends DomainError {
  constructor() {
    super(
      "folie_shop.stock.reservation_holder_invalid",
      "Une réservation nomme son détenteur (son type et son identifiant, sans espace) : un panier, un transfert préparé.",
    );
  }
}

export class ReservationExpiryInPastError extends DomainError {
  constructor(itemRef: string) {
    super(
      "folie_shop.stock.reservation_expiry_past",
      `La réservation de « ${itemRef} » échoirait avant même d'être posée : donnez une échéance à venir, ou aucune.`,
    );
  }
}

/** Le disponible ne suffit pas : la ligne du solde a refusé la réservation. */
export class StockUnavailableError extends BusinessError {
  constructor(itemRef: string, location: string, available: number) {
    super(
      "folie_shop.stock.unavailable",
      `« ${itemRef} » n'est plus disponible en quantité suffisante à « ${location} » : il n'en reste que ${String(Math.max(available, 0))}. Réduisez la quantité, ou servez-vous ailleurs.`,
    );
  }
}

/** La réservation n'est plus vivante : une autre transition l'a gagnée. */
export class ReservationNotLiveError extends BusinessError {
  constructor(itemRef: string, holder: string, state: string) {
    super(
      "folie_shop.stock.reservation_not_live",
      `La réservation de « ${itemRef} » pour ${holder} est ${ENDED_STATES[state] ?? state} : elle ne se consomme plus. Posez une nouvelle réservation si la pièce est encore disponible.`,
    );
  }
}

export class NoLiveReservationError extends BusinessError {
  constructor(holder: string) {
    super(
      "folie_shop.stock.no_live_reservation",
      `${holder} n'a plus aucune réservation en cours : elles ont été consommées, relâchées ou sont échues. Posez une nouvelle réservation avant de faire sortir les pièces.`,
    );
  }
}

/** Les sorties ne disent pas la même quantité que les réservations qu'elles consomment. */
export class ReservationMismatchError extends BusinessError {
  constructor(itemRef: string, location: string, reserved: number, leaving: number) {
    super(
      "folie_shop.stock.reservation_mismatch",
      `${String(reserved)} « ${itemRef} » sont réservés à « ${location} », et ${String(leaving)} en sortiraient : les sorties disent exactement ce qui est réservé. Corrigez le prélèvement, ou relâchez la réservation et posez-en une autre.`,
    );
  }
}

export class ReservationNotDueError extends BusinessError {
  constructor(itemRef: string) {
    super(
      "folie_shop.stock.reservation_not_due",
      `La réservation de « ${itemRef} » n'est pas échue : elle ne peut pas expirer. Relâchez-la si elle ne sert plus.`,
    );
  }
}
