import { AuthorizationError } from "../../../../../platform/shared/errors/app-error.js";

/**
 * Une revue du bon remis pose, modifie ou retire un geste commercial, et son
 * auteur n'en a pas le droit (`b2b_accounting_adjustments_gesture:write`) : rien
 * n'est proposé.
 */
export class GestureRightMissingError extends AuthorizationError {
  constructor() {
    super(
      "accounting.adjustments.gesture_right_missing",
      "Cette revue change les gestes commerciaux du bon, et vous n'avez pas le droit « Geste commercial » : rien n'a été proposé. " +
        "Laissez les gestes comme ils sont, ou demandez ce droit à un administrateur.",
    );
  }
}
