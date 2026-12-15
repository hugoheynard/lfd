import type { OrderItemReference } from "../../../stock/channels/purchasing/index.js";

/** Ce qu'un article de commande joint pour se nommer au stock. */
export const ORDER_OF_ITEM = {
  line: {
    select: {
      order: {
        select: { reference: true, currencyCode: true, supplier: { select: { name: true } } },
      },
    },
  },
} as const;

export interface ItemWithOrder {
  readonly id: string;
  readonly itemRef: string;
  readonly line: {
    readonly order: {
      readonly reference: string;
      readonly currencyCode: string;
      readonly supplier: { readonly name: string };
    };
  };
}

/** Ligne → article de commande tel que le stock le recopie, sans prix. */
export function orderItemReference({ id, itemRef, line }: ItemWithOrder): OrderItemReference {
  return {
    orderItemId: id,
    orderReference: line.order.reference,
    supplierName: line.order.supplier.name,
    currencyCode: line.order.currencyCode,
    sku: itemRef,
  };
}
