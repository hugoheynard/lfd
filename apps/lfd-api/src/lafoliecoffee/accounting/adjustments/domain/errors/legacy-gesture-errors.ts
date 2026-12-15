import { BusinessError } from "../../../../../platform/shared/errors/app-error.js";

/**
 * L'ancien champ `gestures` d'une revue voulait dire « ajoute un complément » :
 * il ne s'applique plus, ni sous ce sens, ni sous un autre. Une page ouverte
 * avant la bascule l'envoie encore.
 */
export class LegacyReviewGesturesError extends BusinessError {
  constructor() {
    super(
      "accounting.adjustments.legacy_review_gestures",
      "Cette page date d'avant un changement : les gestes commerciaux se font maintenant sur le bon lui-même. " +
        "Rien n'a été fait. Rechargez la page, puis refaites la saisie.",
    );
  }
}

/** Une proposition écrite avant la bascule, que l'on valide maintenant. */
export class LegacyGestureProposalError extends BusinessError {
  constructor() {
    super(
      "accounting.adjustments.legacy_gesture_proposal",
      "Cette proposition porte un geste commercial à l'ancienne forme : rien n'a été appliqué. " +
        "Refaites la revue du bon, avec le geste sur la ligne ; si cette proposition attend encore, retirez-la d'abord.",
    );
  }
}
