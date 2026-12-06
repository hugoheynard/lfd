import { DomainError } from "../../../../platform/shared/errors/app-error.js";

/** Une heure de la récupération de contenant n'est pas une heure d'horloge. */
export class InvalidCratePickupTimeError extends DomainError {
  constructor() {
    super(
      "account.address.invalid_crate_pickup",
      "Heure de récupération du contenant invalide : saisissez une heure au format 14:30, le jour même ou le lendemain. Rien n'a été écrit au carnet.",
    );
  }
}

/** Un créneau de récupération sans fin, ou qui ne finit pas après son début. */
export class InvalidCratePickupSlotError extends DomainError {
  constructor() {
    super(
      "account.address.invalid_crate_pickup_slot",
      "Créneau de récupération invalide : la fin doit venir après le début (par exemple de 14:00 à 16:00). Rien n'a été écrit au carnet.",
    );
  }
}
