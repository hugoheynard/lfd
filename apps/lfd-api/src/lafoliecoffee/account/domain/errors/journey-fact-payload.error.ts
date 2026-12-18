import { TechnicalError } from "../../../../platform/shared/errors/app-error.js";

/**
 * Un fait du parcours d'un compte (`company.step_reached`, `support.requested`,
 * `support.handled`) reçu hors de son contrat : sa ligne d'activité n'est pas
 * écrite. C'est une faute d'émetteur, pas une donnée à corriger à la main.
 */
export class JourneyFactPayloadError extends TechnicalError {
  constructor(type: string) {
    super(
      "account_journey_fact.payload_invalid",
      `Le fait « ${type} » reçu est illisible (identifiant, sujet ou instant manquant) : sa ` +
        "ligne d'activité n'a pas été écrite. Le message reste dans la boîte d'envoi ; corriger " +
        "l'émetteur puis le rejouer depuis la carte de santé.",
    );
  }
}
