import { TechnicalError } from "../../../platform/shared/errors/app-error.js";
import type { PromotionBuyerKind } from "../../promotions/domain/promotion-targeting.js";
import { asOrderBuyerKind, type OrderBuyerKind } from "../domain/value-objects/order-buyer-kind.js";
import { asOrderPromotionBuyerKind } from "../domain/value-objects/order-promotion-buyer-kind.js";

/**
 * Lit `orders.buyer_kind` dans le vocabulaire du domaine. Refuse plutôt que
 * de replier sur `registered` : la colonne est tenue par un CHECK, une valeur
 * inconnue dit que la base a été élargie sans que le lecteur suive.
 *
 * @throws {UnknownOrderBuyerKindError} valeur hors du CHECK.
 */
export function buyerKindOf(orderId: string, value: string): OrderBuyerKind {
  const kind = asOrderBuyerKind(value);
  if (kind === null) {
    throw new UnknownOrderBuyerKindError(orderId, value);
  }
  return kind;
}

/** Une porte de passation inconnue en base — 500. */
export class UnknownOrderBuyerKindError extends TechnicalError {
  constructor(orderId: string, value: string) {
    super(
      "orders.buyer_kind.unknown",
      `La commande ${orderId} porte une porte de passation inconnue (« ${value} ») : seules « guest » et « registered » existent. ` +
        "La base a été modifiée hors du code — ne pas modifier cette commande, et prévenir l'équipe technique.",
    );
  }
}

/**
 * Lit `orders.promotion_buyer_kind` : `null` reste `null` (la commande se lit
 * avec sa porte, `promotionBuyerKindOf`). Refuse une valeur hors du CHECK,
 * pour la même raison que {@link buyerKindOf}.
 *
 * @throws {UnknownOrderPromotionBuyerKindError} valeur hors du CHECK.
 */
export function promotionBuyerKindColumnOf(
  orderId: string,
  value: string | null,
): PromotionBuyerKind | null {
  if (value === null) {
    return null;
  }
  const kind = asOrderPromotionBuyerKind(value);
  if (kind === null) {
    throw new UnknownOrderPromotionBuyerKindError(orderId, value);
  }
  return kind;
}

/** Un public des promotions inconnu en base — 500. */
export class UnknownOrderPromotionBuyerKindError extends TechnicalError {
  constructor(orderId: string, value: string) {
    super(
      "orders.promotion_buyer_kind.unknown",
      `La commande ${orderId} porte un public de promotions inconnu (« ${value} ») : seuls « guest », « registered » et « unknown » existent. ` +
        "La base a été modifiée hors du code — ne pas modifier cette commande, et prévenir l'équipe technique.",
    );
  }
}
