import {
  BusinessError,
  DomainError,
  ResourceNotFoundError,
  TechnicalError,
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

/**
 * **La valeur gardée d'une commande interne ne se somme pas** : absente,
 * négative, une TVA au-dessus du TTC, ou des parts par taux qui ne font pas
 * la TVA totale. La base le refuse d'ordinaire (`orders_offer_together`) :
 * c'est une écriture hors de l'application, et le relevé du mois ne
 * l'arrondit pas en silence.
 */
export class InHouseOfferedValueIncoherentError extends TechnicalError {
  constructor(orderNumber: string, why: string) {
    super(
      "accounting.in_house_pointage.offered_value_incoherent",
      `La valeur gardée de la commande ${orderNumber} ne se lit pas (${why}) : le total du restaurant n'est pas calculé. ` +
        "Signalez cette commande à l'équipe technique avec son numéro ; elle seule peut relire la valeur en base.",
    );
  }
}
