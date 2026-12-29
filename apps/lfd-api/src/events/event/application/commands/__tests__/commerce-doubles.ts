import {
  type EventArticle,
  EventArticles,
  type EventCustomer,
  EventCustomers,
  type EventLinkedOrder,
  EventLinkedOrders,
  EventPickupPoints,
  type EventQuote,
  EventQuotes,
} from "../../../../channels/commerce/index.js";
import { customer } from "../../../domain/value-objects/__tests__/order-terms-fixtures.js";

/** Un client servi : celui du domaine, et ce que le commerce dit en plus. */
export function servedCustomer(overrides: Partial<EventCustomer> = {}): EventCustomer {
  return { ...customer(), isPending: false, ...overrides };
}

/** Le catalogue de l'équipe ; il note chaque lecture. */
export class KnownArticles extends EventArticles {
  readonly resolved: (readonly string[])[] = [];

  constructor(private readonly known: readonly EventArticle[] = []) {
    super();
  }

  list(): Promise<readonly EventArticle[]> {
    return Promise.resolve(this.known);
  }

  resolve(skus: readonly string[]): Promise<ReadonlyMap<string, EventArticle>> {
    this.resolved.push(skus);
    const found = this.known.filter(({ sku }) => skus.includes(sku));
    return Promise.resolve(new Map(found.map((article) => [article.sku, article])));
  }
}

/** Les clients que le commerce sert ; tout autre est inconnu. */
export class KnownCustomers extends EventCustomers {
  constructor(private readonly known: ReadonlyMap<string, EventCustomer>) {
    super();
  }

  find(companyId: string): Promise<EventCustomer | null> {
    return Promise.resolve(this.known.get(companyId) ?? null);
  }
}

/** Les commandes de l'atelier que le commerce connaît ; il note chaque lecture. */
export class KnownLinkedOrders extends EventLinkedOrders {
  readonly asked: (readonly string[])[] = [];

  constructor(private readonly known: readonly EventLinkedOrder[] = []) {
    super();
  }

  find(orderIds: readonly string[]): Promise<readonly EventLinkedOrder[]> {
    this.asked.push(orderIds);
    return Promise.resolve(this.known.filter(({ orderId }) => orderIds.includes(orderId)));
  }
}

/** Un seul point ouvert, `pk_1` ; il note ce qu'on lui demande. */
export class KnownPickupPoints extends EventPickupPoints {
  readonly asked: string[] = [];

  nameOf(pickupAddressId: string): Promise<string | null> {
    this.asked.push(pickupAddressId);
    return Promise.resolve(pickupAddressId === "pk_1" ? "Labo" : null);
  }
}

/** Les devis de la comptabilité ; tout autre est inconnu. */
export class KnownQuotes extends EventQuotes {
  constructor(private readonly known: readonly EventQuote[] = []) {
    super();
  }

  find(quoteId: string): Promise<EventQuote | null> {
    return Promise.resolve(this.known.find((quote) => quote.id === quoteId) ?? null);
  }
}
