import type { OrderExternalOrderNumber } from "../entities/order-external-order-number.js";

/**
 * Le mur sous lequel la ligne se verrouille : l'équipe atteint toute
 * commande ; un client ne verrouille qu'une commande de la société qu'il
 * atteint, `company_id` dans la requête même.
 */
export type ExternalOrderNumberWall =
  { readonly kind: "staff" } | { readonly kind: "company"; readonly companyId: string };

/**
 * Port d'**écriture** de la référence de commande du client (§ 3) — il prend
 * et rend l'agrégat {@link OrderExternalOrderNumber}.
 *
 * `lock` prend le verrou de la ligne `orders` que prend aussi l'émission de
 * la facture : une correction passe avant l'émission, ou après — la commande
 * est alors facturée, et la correction refusée.
 */
export abstract class OrderExternalOrderNumberRepository {
  /** `SELECT … FOR UPDATE` sur `orders` sous le mur, puis la relit ; `null` hors du mur ou inconnue. */
  abstract lock(
    orderId: string,
    wall: ExternalOrderNumberWall,
  ): Promise<OrderExternalOrderNumber | null>;

  /** Écrit la référence que l'agrégat demande ; rien si elle n'a pas changé. */
  abstract save(order: OrderExternalOrderNumber): Promise<void>;
}
