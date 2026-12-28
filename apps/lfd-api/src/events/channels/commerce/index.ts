/**
 * **Le canal des événements vers le commerce**
 * (`documentation/evenements/les-evenements.md`, § 7) — la seule surface du
 * bloc que `lafoliecoffee` atteint. Ce que le bloc demande, déclaré ici et
 * implémenté par le commerce ; `events → lafoliecoffee` reste interdit.
 */
export { EventArticles, type EventArticle } from "./event-articles.js";
export { EventCustomers, type EventCustomer, type EventCustomerBuyer } from "./event-customers.js";
export { EventPickupPoints } from "./event-pickup-points.js";
export { EventQuotes, type EventQuote } from "./event-quotes.js";
