/**
 * **Le canal des événements vers le commerce**
 * (`documentation/evenements/les-evenements.md`, § 7) — la seule surface du
 * bloc que `lafoliecoffee` atteint. `events → lafoliecoffee` reste interdit.
 *
 * Ce que le bloc demande, déclaré ici et implémenté par le commerce :
 */
export { EventArticles, type EventArticle } from "./event-articles.js";
export { EventCustomers, type EventCustomer, type EventCustomerBuyer } from "./event-customers.js";
export { type EventLinkedOrder, EventLinkedOrders } from "./event-linked-orders.js";
export { EventPickupPoints } from "./event-pickup-points.js";
export { EventQuotes, type EventQuote } from "./event-quotes.js";
/** Ce que le bloc sait faire et répondre, déclaré et implémenté par lui : */
export {
  EventPurchaseOrders,
  type EventSupplyPlacement,
  type EventSupplyRequest,
} from "./event-purchase-orders.js";
export { EventOrderOrigins } from "./event-order-origins.js";
