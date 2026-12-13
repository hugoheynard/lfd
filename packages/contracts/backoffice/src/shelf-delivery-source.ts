/**
 * **La vitrine d'où part une livraison sur stock**, lue par la saisie de
 * l'équipe (`GET /admin/orders/shelf-delivery-source`).
 *
 * C'est le point que la passation fige en `shelf_site_id` : le point de départ
 * des tournées, résolu au moment de la lecture. Servi sous le droit de la
 * saisie (`b2b_place_order:write`) plutôt que sous ceux des réglages de la
 * livraison : un commercial qui peut passer la commande doit pouvoir nommer
 * la vitrine et borner le catalogue à son reste.
 */
export interface ShelfDeliverySourceView {
  /** `null` : aucun point ne fait départ des tournées — la passation refusera. */
  readonly point: ShelfDeliverySourcePoint | null;
}

export interface ShelfDeliverySourcePoint {
  readonly pickupAddressId: string;
  readonly label: string;
}
