/**
 * **Les faits durables des achats** (`plan-stock.md`, § 7.2, § 11) : ceux qui
 * peuvent réduire l'à venir d'un entrepôt sans que le stock le décide. Écrits
 * dans la boîte d'envoi, dans la transaction de leur geste, et livrés à chaque
 * `@DurableHandler` qui s'y abonne. Les autres faits des achats ne vont qu'au
 * journal : personne ne les écoute.
 */
export const PURCHASING_DURABLE_FACTS = {
  orderLineReduced: "folie_shop_purchase_order.line_reduced",
  orderClosed: "folie_shop_purchase_order.closed",
  shipmentLost: "folie_shop_shipment.lost",
  shipmentDestinationChanged: "folie_shop_shipment.destination_changed",
} as const;
