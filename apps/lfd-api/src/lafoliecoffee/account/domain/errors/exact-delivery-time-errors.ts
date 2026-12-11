import { BusinessError } from "../../../../platform/shared/errors/app-error.js";

/** Le client a touché à l'heure précise de son adresse, que seule l'équipe règle. */
export class ExactDeliveryTimeReservedError extends BusinessError {
  constructor() {
    super(
      "account.address.exact_time_reserved",
      "La livraison à heure précise se règle avec votre commercial : contactez-le pour la " +
        "poser, la changer ou la retirer. Le reste de l'adresse se modifie ici.",
    );
  }
}
