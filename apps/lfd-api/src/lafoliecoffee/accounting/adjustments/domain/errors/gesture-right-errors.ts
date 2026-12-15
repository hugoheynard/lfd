import { AuthorizationError } from "../../../../../platform/shared/errors/app-error.js";

/**
 * Une revue du bon remis porte un geste commercial, et son auteur n'a pas le
 * droit de le faire (`b2b_accounting_adjustments_gesture:write`,
 * `plan-geste-commercial.md`, § 6) : rien n'est proposé.
 */
export class GestureRightMissingError extends AuthorizationError {
  constructor() {
    super(
      "accounting.adjustments.gesture_right_missing",
      "Cette revue porte un geste commercial, et vous n'avez pas le droit « Geste commercial » : rien n'a été proposé. " +
        "Retirez le geste, ou demandez ce droit à un administrateur.",
    );
  }
}
