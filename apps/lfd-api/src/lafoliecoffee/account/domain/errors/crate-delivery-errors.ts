import { DomainError } from "../../../../platform/shared/errors/app-error.js";

/** L'heure de récupération de le contenant n'est pas une heure d'horloge. */
export class InvalidCratePickupTimeError extends DomainError {
  constructor() {
    super(
      "account.address.invalid_crate_pickup",
      "Heure de récupération de le contenant invalide : saisissez une heure au format 14:30, le jour même ou le lendemain. Rien n'a été écrit au carnet.",
    );
  }
}
