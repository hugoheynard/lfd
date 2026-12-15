import { BusinessError } from "../../../../../platform/shared/errors/app-error.js";

/** La commande a été annulée entre le rattachement et la validation de la réception. */
export class ReceivedOrderCancelledError extends BusinessError {
  constructor(reference: string) {
    super(
      "folie_shop.receiving.order_cancelled",
      `La commande ${reference} est annulée : elle ne reçoit plus de pièces. Rattachez-les à une autre commande, ou déclarez-les hors commande, puis validez la réception.`,
    );
  }
}
