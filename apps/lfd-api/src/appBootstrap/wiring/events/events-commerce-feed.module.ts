import { Global, Module } from "@nestjs/common";

import {
  EventArticles,
  EventCustomers,
  EventLinkedOrders,
  EventPickupPoints,
  EventQuotes,
} from "../../../events/channels/commerce/index.js";
import { AccountModule } from "../../../lafoliecoffee/account/account.module.js";
import { AccountEventCustomers } from "../../../lafoliecoffee/account/infrastructure/account-event-customers.js";
import { AccountingModule } from "../../../lafoliecoffee/accounting/accounting.module.js";
import { ManualQuoteEventQuotes } from "../../../lafoliecoffee/accounting/manual-invoicing/infrastructure/manual-quote-event-quotes.js";
import { CatalogModule } from "../../../lafoliecoffee/catalog/catalog.module.js";
import { CatalogEventArticles } from "../../../lafoliecoffee/catalog/infrastructure/catalog-event-articles.js";
import { PrismaEventLinkedOrders } from "../../../lafoliecoffee/orders/infrastructure/prisma-event-linked-orders.js";
import { SiteEventPickupPoints } from "../../../lafoliecoffee/pickup-addresses/infrastructure/site-event-pickup-points.js";
import { PickupAddressesModule } from "../../../lafoliecoffee/pickup-addresses/pickup-addresses.module.js";

/**
 * **Le fil des événements vers le commerce, relié**
 * (`documentation/evenements/les-evenements.md`, § 7) : le client d'un
 * événement (`account`), le nom d'un point de retrait (`pickup-addresses`),
 * le devis libre qu'on lui rattache (`accounting`), les produits que ses
 * lignes nomment (`catalog`) et où en est la commande de l'atelier (`orders`).
 *
 * `@Global` pour la raison des autres fils : `events` ne peut pas importer le
 * commerce, et le commerce n'importe de lui que son canal.
 */
@Global()
@Module({
  imports: [AccountModule, AccountingModule, CatalogModule, PickupAddressesModule],
  providers: [
    { provide: EventArticles, useClass: CatalogEventArticles },
    { provide: EventCustomers, useExisting: AccountEventCustomers },
    { provide: EventLinkedOrders, useClass: PrismaEventLinkedOrders },
    { provide: EventPickupPoints, useClass: SiteEventPickupPoints },
    { provide: EventQuotes, useExisting: ManualQuoteEventQuotes },
  ],
  exports: [EventArticles, EventCustomers, EventLinkedOrders, EventPickupPoints, EventQuotes],
})
export class EventsCommerceFeedModule {}
