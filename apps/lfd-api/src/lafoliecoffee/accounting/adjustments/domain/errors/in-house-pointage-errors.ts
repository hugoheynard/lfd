import {
  BusinessError,
  DomainError,
  ResourceNotFoundError,
} from "../../../../../platform/shared/errors/app-error.js";

/** Le mois du pointage des restaurants ne se lit pas. */
export class InHouseMonthInvalidError extends DomainError {
  constructor(month: string) {
    super(
      "accounting.in_house_pointage.month_invalid",
      `Le mois « ${month} » ne se lit pas : il s'écrit AAAA-MM (par exemple 2026-03). Choisissez le mois dans l'onglet « Restaurants ».`,
    );
  }
}

/**
 * **Le lot d'un restaurant est refusé en entier** : au moins une commande
 * n'est pas une interne de ce restaurant dans ce mois, ou porte un écart.
 * Rien n'est pointé ; la phrase nomme chaque commande fautive.
 */
export class InHousePointageRefusedError extends BusinessError {
  constructor(faults: readonly string[]) {
    super(
      "accounting.in_house_pointage.refused",
      `Rien n'est pointé : ${String(faults.length)} commande(s) ne peuvent pas l'être — ${faults.join(" ; ")}. ` +
        "Réglez ces écarts (ou retirez ces commandes de la sélection), puis pointez de nouveau.",
    );
  }
}

/** Le restaurant du pointage est introuvable dans l'annuaire. */
export class InHouseRestaurantNotFoundError extends ResourceNotFoundError {
  constructor(companyId: string) {
    super(
      "accounting.in_house_pointage.restaurant_not_found",
      `Le restaurant ${companyId} est introuvable : relisez l'onglet « Restaurants », puis pointez depuis la carte de ce restaurant.`,
    );
  }
}
