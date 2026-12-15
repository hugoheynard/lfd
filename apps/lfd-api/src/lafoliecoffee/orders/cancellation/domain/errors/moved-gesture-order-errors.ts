import { BusinessError } from "../../../../../platform/shared/errors/app-error.js";

/** Le complément est déjà facturé, relevé ou prélevé : il ne s'annule plus. */
export class MovedGestureOrderEngagedError extends BusinessError {
  constructor(orderId: string) {
    super(
      "orders.moved_gesture.engaged",
      `Le complément ${orderId} est déjà facturé, relevé ou prélevé : son geste commercial ne se ramène plus sur le bon d'origine. Rien n'a été fait.`,
    );
  }
}

/** Le complément n'est plus celui que la revue a jugé : rien n'a franchi. */
export class MovedGestureOrderNotCancelledError extends BusinessError {
  constructor(orderId: string) {
    super(
      "orders.moved_gesture.not_cancelled",
      `Le complément ${orderId} n'est pas un geste commercial remis de cette commande, ou vient de changer : rien n'a été fait. Rouvrez la revue du bon.`,
    );
  }
}
