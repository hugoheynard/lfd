import {
  PaymentMethodsOfEntity,
  type EntityPaymentMethods,
} from "../../../../../payment/channels/requests/index.js";

/** `payment` doublé : chaque société a les comptes de carte prêts qu'on lui donne, les autres aucun. */
export class ReadyCardAccounts extends PaymentMethodsOfEntity {
  readonly asked: string[] = [];

  constructor(private readonly byEntity: ReadonlyMap<string, readonly string[]> = new Map()) {
    super();
  }

  of(legalEntityId: string): Promise<EntityPaymentMethods | null> {
    this.asked.push(legalEntityId);
    const accounts = this.byEntity.get(legalEntityId) ?? [];
    return Promise.resolve({
      card: { available: accounts.length > 0, accounts },
      transfer: { available: false },
    });
  }
}
