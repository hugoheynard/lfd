import type { OrderLineView, OrderOrigin, SettlementRegime } from "@lfd/contracts";

/**
 * **Une commande passée d'un particulier, à reprendre à la saisie**
 * (`GET /admin/counter/particulars/:buyerUserId/orders`) : de quoi la
 * reconnaître et recopier ses lignes. Ni adresse, ni note, ni coordonnées :
 * qui saisit n'a pas forcément le droit de lire les commandes.
 */
export interface CounterParticularPastOrderView {
  readonly id: string;
  readonly orderNumber: string;
  /** ISO. Passée le. */
  readonly placedAt: string;
  readonly origin: OrderOrigin;
  readonly settlement: SettlementRegime;
  /** TTC, en centimes. */
  readonly totalCents: number;
  readonly lines: readonly CounterParticularPastLineView[];
}

/** Une ligne payée : le cadeau d'une promotion n'y est pas, il ne se reprend pas. */
export type CounterParticularPastLineView = Pick<
  OrderLineView,
  "sku" | "productName" | "quantity" | "saleUnit" | "unitPriceMillicents"
>;
