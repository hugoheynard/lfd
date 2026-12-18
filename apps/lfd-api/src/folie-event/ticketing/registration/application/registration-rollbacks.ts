import { BusinessError } from "../../../../platform/shared/errors/app-error.js";

/**
 * Des signaux qui annulent la transaction de l'inscription sans être des
 * refus : `RegisterHandler` les rattrape TOUJOURS, ils ne sortent jamais en
 * réponse. Ils dérivent d'une erreur métier pour qu'un oubli ne fasse pas une
 * 500, mais ils n'ont rien à dire au public.
 */

/**
 * Le plafond de l'adresse est dépassé, et il restait assez de places : les
 * places prises pour le vérifier sont rendues par l'annulation, et la réponse
 * reste 202 (`plan-e2.md`, § 5.2).
 */
export class AddressCapReached extends BusinessError {
  constructor() {
    super("folie_event.registration.address_cap_reached", "Plafond de l'adresse atteint.");
  }
}

/**
 * La même demande, partie deux fois en même temps : l'autre a enregistré son
 * inscription d'abord. Tout ce que celle-ci a pris s'annule, et le
 * gestionnaire relit la gagnante.
 */
export class RequestAlreadyRecorded extends BusinessError {
  constructor() {
    super("folie_event.registration.request_recorded", "Demande déjà enregistrée.");
  }
}
