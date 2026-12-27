import {
  BusinessError,
  DomainError,
  TechnicalError,
} from "../../../../platform/shared/errors/app-error.js";

/** L'heure du secours n'est pas `HH:MM` sur 24 h. */
export class InvalidFallbackTimeError extends DomainError {
  constructor(raw: string) {
    super(
      "production.plan_arrest.invalid_fallback_time",
      `L'heure de l'arrêt de secours « ${raw} » n'est pas une heure : saisissez-la au format HH:MM, entre 00:00 et 23:59.`,
    );
  }
}

/** Passer en manuel alors qu'aucune heure limite générale n'est posée. */
export class ManualArrestWithoutCutoffError extends BusinessError {
  constructor() {
    super(
      "production.plan_arrest.no_general_cutoff",
      "Aucune heure limite générale n'est posée : l'arrêt à la main n'aurait ni rappel, ni arrêt de secours. Posez d'abord l'heure limite dans Réglages › Commandes › Heure limite, puis revenez choisir l'arrêt à la main.",
    );
  }
}

/** La ligne en base ne dit pas un réglage possible : un défaut de schéma, pas un refus. */
export class InvalidPlanArrestSettingError extends TechnicalError {
  constructor() {
    super(
      "production.plan_arrest.unreadable",
      "Le réglage de l'arrêt du plan est illisible en base : le fournil ne sait pas qui arrête le plan. Rien n'a été écrit ; signalez-le à l'équipe technique.",
    );
  }
}
