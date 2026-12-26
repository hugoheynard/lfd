import type { OrderGiftView, QuotedGiftView } from "@lfd/contracts";

import type { OrderGiftLine } from "../../domain/value-objects/gift-line.js";

/** Ce que les vues disent d'un cadeau, où qu'il soit rangé. */
type QuotedGift = Pick<OrderGiftLine, "sku" | "productName" | "quantity" | "value">;
type ServedGift = QuotedGift & Pick<OrderGiftLine, "vatRate" | "allergens">;

/** Le cadeau d'un devis, à part des lignes ; un champ absent sans cadeau. */
export function quotedGiftsOf(gift: QuotedGift | null): {
  readonly gifts?: readonly QuotedGiftView[];
} {
  return gift === null ? {} : { gifts: [quotedGiftOf(gift)] };
}

/** Le cadeau d'une commande, à part des lignes ; un champ absent sans cadeau. */
export function orderGiftsOf(gift: ServedGift | null): {
  readonly gifts?: readonly OrderGiftView[];
} {
  return gift === null
    ? {}
    : { gifts: [{ ...quotedGiftOf(gift), vatRate: gift.vatRate, allergens: gift.allergens }] };
}

/** Une valeur qui n'a pas été figée se dit `null`, jamais 0. */
function quotedGiftOf(gift: QuotedGift): QuotedGiftView {
  return {
    sku: gift.sku,
    productName: gift.productName,
    quantity: gift.quantity,
    unitValueMillicents: gift.value?.millicents ?? null,
    unitValueTtcCents: gift.value?.ttcCents ?? null,
  };
}
