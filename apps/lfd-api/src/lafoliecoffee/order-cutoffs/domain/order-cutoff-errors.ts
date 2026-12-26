import { SHELF_HOLD_MINUTES_MAX, SHELF_HOLD_MINUTES_MIN } from "@lfd/backoffice-contracts";

import { BusinessError, DomainError } from "../../../platform/shared/errors/app-error.js";

/**
 * Une demande vise un point de retrait ou un jour de semaine.
 *
 * Décision de Hugo du 2026-10-21 (`limites-de-commande/schema-des-reglages.md`
 * §4, point 4) : il n'y a plus qu'une heure limite, la générale. **400** : la
 * demande vise une portée qui n'existe plus comme réglage, et le message dit
 * quoi faire à la place.
 */
export class OrderCutoffScopeRetiredError extends DomainError {
  constructor() {
    super(
      "order_cutoffs.scope_retired",
      "Les heures limites par point de retrait ou par jour de la semaine ont été retirées : il n'y a plus qu'une heure limite, la générale, pour tous les points et tous les jours. Réglez-la sans point ni jour dans Réglages › Commandes › Heure limite ; pour un produit qui demande plus de temps, posez sa limite dans Référentiel › Limites de commande.",
    );
  }
}

/**
 * Une autre règle générale a été posée entre la lecture et l'écriture — deux
 * membres du staff ont validé en même temps. Refus **métier** : la base n'en
 * tient qu'une (index `order_cutoffs_single_rule`).
 */
export class DuplicateOrderCutoffError extends BusinessError {
  constructor() {
    super(
      "order_cutoffs.duplicate",
      "L'heure limite générale vient d'être posée par quelqu'un d'autre. Rechargez la page pour voir la règle en place, puis modifiez-la si besoin.",
    );
  }
}

/** L'heure limite du réassort n'est pas une heure de pendule (lot R3a, 2026-10-21). */
export class InvalidResupplyCutoffTimeError extends DomainError {
  constructor(readonly time: string) {
    super(
      "order_cutoff_settings.invalid_resupply_time",
      `L'heure limite du réassort doit être une heure de 00:00 à 23:59 (reçu : « ${time} »). Choisissez une heure dans le champ, par exemple 20:00.`,
    );
  }
}

/**
 * Un délai de relance d'un retrait en retard n'est pas un nombre entier de
 * minutes positif ou nul (2026-10-25).
 */
export class InvalidNudgeDelayError extends DomainError {
  constructor(readonly minutes: number) {
    super(
      "order_cutoff_settings.invalid_nudge_delay",
      `Le délai d'une relance se compte en minutes entières après la fin du créneau, 0 ou plus (reçu : ${String(minutes)}). Saisissez par exemple 0 pour proposer le geste dès la fin du créneau, ou 15.`,
    );
  }
}

/** La tolérance de retard n'est pas un nombre entier de minutes ≥ 0 (Hugo, 2026-11-03). */
export class InvalidLateToleranceError extends DomainError {
  constructor(readonly minutes: number) {
    super(
      "order_cutoff_settings.invalid_late_tolerance",
      `La tolérance de retard se compte en minutes entières après la fin du créneau, 0 ou plus (reçu : ${String(minutes)}). Saisissez par exemple 15 pour qu'une commande ne passe en retard qu'un quart d'heure après la fin de son créneau, ou 0 pour dès la première minute.`,
    );
  }
}

/**
 * La durée pendant laquelle un paiement en cours tient le stock de la vitrine
 * sort de ses bornes, ou n'est pas un nombre entier de minutes (lot L3, 2026-11-02).
 */
export class InvalidShelfHoldMinutesError extends DomainError {
  constructor(readonly minutes: number) {
    super(
      "order_cutoff_settings.invalid_shelf_hold",
      `Un paiement en cours garde le stock pendant un nombre entier de minutes, de ${String(SHELF_HOLD_MINUTES_MIN)} à ${String(SHELF_HOLD_MINUTES_MAX)} (reçu : ${String(minutes)}). Saisissez par exemple 15 ou 30.`,
    );
  }
}

/** Une sélection du jour même qui ne désigne rien (Hugo, 2026-12-26). */
export class EmptySameDaySelectionError extends DomainError {
  constructor() {
    super(
      "order_cutoff_settings.empty_same_day_selection",
      "La sélection du jour même est vide : choisissez au moins une opération ou un article. Pour ne rien vendre aujourd'hui aux particuliers, décochez « Particuliers : commander pour aujourd'hui ».",
    );
  }
}

/** Une sélection du jour même nomme ce que les particuliers ne peuvent pas acheter. */
export class UnknownSameDaySelectionError extends BusinessError {
  constructor(
    readonly operationKeys: readonly string[],
    readonly skus: readonly string[],
  ) {
    const named = [...operationKeys, ...skus].map((value) => `« ${value} »`).join(", ");
    super(
      "order_cutoff_settings.unknown_same_day_selection",
      `Les particuliers ne peuvent pas acheter ${named} : l'opération est inconnue, archivée ou réservée aux pros, ou l'article n'est pas à leur catalogue. Retirez-le de la sélection du jour même, puis enregistrez.`,
    );
  }
}
