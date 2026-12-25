import type { Order } from "../../domain/entities/order.js";
import type { ExpectedGift, GiftedBasketLine, OrderGifts } from "../../domain/ports/order-gifts.js";

/** Ce qu'une passation en ligne dit du cadeau que son écran a montré. */
interface GiftedPayload {
  readonly lines: readonly GiftedBasketLine[];
  readonly expectedGiftOfferId?: string | undefined;
  readonly expectedGiftQuantity?: number | undefined;
}

/**
 * **Ajoute la ligne offerte à une commande qu'on compose**
 * (`documentation/promotions/plan-cadeaux-de-commande.md`, C5) — partagé par les
 * deux passations en ligne, et par elles seules : ni la saisie de l'équipe, ni une
 * échéance récurrente, ni un complément ne passent ici (C9).
 *
 * Avant le règlement : un cadeau qui n'est plus celui qu'on a vu refuse sans
 * qu'aucune intention de paiement existe.
 *
 * @throws {OrderGiftExhaustedError} ce n'est plus le cadeau que le client a vu.
 */
export async function addProposedGift(
  gifts: OrderGifts,
  order: Order,
  payload: GiftedPayload,
  { companyId, at }: { readonly companyId: string | null; readonly at: Date },
): Promise<void> {
  const gift = await gifts.propose(
    { lines: payload.lines, clientele: order.clientele, companyId, at },
    expectedGiftOf(payload),
  );
  if (gift !== null) {
    order.addGift(gift);
  }
}

function expectedGiftOf(payload: GiftedPayload): ExpectedGift | null {
  return payload.expectedGiftOfferId === undefined
    ? null
    : { offerId: payload.expectedGiftOfferId, quantity: payload.expectedGiftQuantity };
}
