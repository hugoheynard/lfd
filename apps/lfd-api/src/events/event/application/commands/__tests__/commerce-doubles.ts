import {
  type EventCustomer,
  EventCustomers,
  EventPickupPoints,
  type EventQuote,
  EventQuotes,
} from "../../../../channels/commerce/index.js";

/** Les clients que le commerce sert ; tout autre est inconnu. */
export class KnownCustomers extends EventCustomers {
  constructor(private readonly known: ReadonlyMap<string, EventCustomer>) {
    super();
  }

  find(companyId: string): Promise<EventCustomer | null> {
    return Promise.resolve(this.known.get(companyId) ?? null);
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
