import type { Prisma } from "../../../platform/database/client/client.js";

/**
 * **Un article vendu compte une fois.** Un geste commercial refacture, sur un
 * complément (`order_supplement.kind = 'gesture'`), des articles que la
 * commande d'origine compte déjà : ce complément n'est pas une vente de plus.
 * Les autres compléments portent des articles partis en plus, et comptent.
 */
export const SOLD_ONCE = {
  NOT: { supplementOf: { is: { kind: "gesture" } } },
} as const satisfies Prisma.OrderWhereInput;
