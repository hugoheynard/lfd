import { BusinessError } from "../../../../platform/shared/errors/app-error.js";

/** Une promesse est née pendant le geste : la relâcher prendrait les verrous à contresens. */
export class ReservationsMovedError extends BusinessError {
  constructor(holder: string) {
    super(
      "folie_shop.stock.reservations_moved",
      `Des pièces viennent d'être promises à ${holder} pendant ce geste, et rien n'a été enregistré. Réessayez.`,
    );
  }
}
