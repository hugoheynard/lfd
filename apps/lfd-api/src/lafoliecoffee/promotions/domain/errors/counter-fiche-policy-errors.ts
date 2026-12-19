import { BusinessError, TechnicalError } from "../../../../platform/shared/errors/app-error.js";
import type { CounterFicheAudience } from "../counter-fiche-audience.js";

/** Les mots de l'écran pour chaque choix, cités par les refus. */
const AUDIENCE_WORDS: Readonly<Record<CounterFicheAudience, string>> = {
  registered: "les promotions des particuliers inscrits",
  guest: "les promotions des particuliers invités",
  none: "ni celles des invités ni celles des inscrits",
};

/** Le réglage dit déjà ce qu'on lui demande : rien ne s'écrit, rien ne se trace. */
export class CounterFicheAudienceUnchangedError extends BusinessError {
  constructor(readonly audience: CounterFicheAudience) {
    super(
      "promotions.counter_fiche_audience_unchanged",
      `Les fiches sans compte du comptoir reçoivent déjà ${AUDIENCE_WORDS[audience]} : rien n'a changé. Rechargez la page des promotions pour voir le réglage en vigueur.`,
    );
  }
}

/** Une valeur en base hors du CHECK : la base a été élargie sans que le code suive. */
export class UnknownCounterFicheAudienceError extends TechnicalError {
  constructor(readonly value: string) {
    super(
      "promotions.counter_fiche_audience_unknown",
      `Le réglage des fiches du comptoir porte une valeur inconnue (« ${value} ») : seules « registered », « guest » et « none » existent. La base a été modifiée hors du code — prévenir l'équipe technique.`,
    );
  }
}
