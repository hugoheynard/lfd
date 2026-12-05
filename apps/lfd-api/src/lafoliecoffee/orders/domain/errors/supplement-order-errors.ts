import { BusinessError, DomainError } from "../../../../platform/shared/errors/app-error.js";

/**
 * Les refus de la fabrique d'un **complément constaté après coup**
 * (`supply = after_the_fact`, `le-pointage-et-les-rattrapages.md`) :
 * une petite commande saisie par l'équipe, pour la journée de son origine,
 * qui facture quelque chose.
 */

/** Un complément est toujours une saisie de l'équipe : le client n'atteint pas ce chemin. */
export class SupplementWithoutStaffError extends DomainError {
  constructor() {
    super(
      "orders.supplement.without_staff",
      "Un complément constaté après coup est saisi par l'équipe, au nom de qui l'a constaté : il ne peut pas naître sans elle.",
    );
  }
}

/** Un complément porte la journée de son origine : c'est elle qui le met sur la même facture. */
export class SupplementWithoutDayError extends DomainError {
  constructor() {
    super(
      "orders.supplement.without_day",
      "Un complément constaté après coup porte la journée de sa commande d'origine : celle-ci n'en a pas, rien n'a été fait.",
    );
  }
}

/** Un complément à zéro ne facturerait rien : son régime serait « sans montant », jamais « au compte ». */
export class SupplementNothingToBillError extends BusinessError {
  constructor() {
    super(
      "orders.supplement.nothing_to_bill",
      "Rien à facturer : ce complément ne coûte rien. Rien n'a été fait.",
    );
  }
}

/** Le complément d'une offerte ne vaut rien : il n'y aurait rien à offrir. */
export class OfferedSupplementWithoutValueError extends BusinessError {
  constructor() {
    super(
      "orders.supplement.offered_without_value",
      "Ce complément d'une commande offerte ou interne ne vaut rien : il n'y a rien à offrir. Rien n'a été fait.",
    );
  }
}
