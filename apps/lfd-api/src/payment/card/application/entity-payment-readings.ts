import { Injectable } from "@nestjs/common";

import { CreditorAccountOf } from "../../../legal-entities/channels/readings/creditor-account-of.js";
import { CardAccountsOfEntity } from "../../channels/requests/card-accounts-of-entity.js";
import {
  type EntityPaymentMethods,
  PaymentMethodsOfEntity,
} from "../../channels/requests/payment-methods-of-entity.js";
import { CardProviders } from "../domain/ports/card-providers.js";
import { EntityCardAccountsReader } from "../domain/ports/entity-card-accounts.reader.js";

/**
 * Les comptes rattachés à la société, gardés s'ils sont prêts : instanciés par
 * `CardProviders`, c'est-à-dire leurs trois secrets posés.
 */
@Injectable()
export class BlockCardAccountsOfEntity extends CardAccountsOfEntity {
  constructor(
    private readonly linked: EntityCardAccountsReader,
    private readonly providers: CardProviders,
  ) {
    super();
  }

  async of(legalEntityId: string): Promise<readonly string[]> {
    const ready = new Set(this.providers.accounts().map((account) => account.name));
    const linked = await this.linked.accountsOf(legalEntityId);
    return linked.filter((account) => ready.has(account));
  }
}

/**
 * La carte par les comptes prêts, le virement par le compte créancier que
 * `legal-entities` dit complet (`missingToCollect` vide).
 */
@Injectable()
export class BlockPaymentMethodsOfEntity extends PaymentMethodsOfEntity {
  constructor(
    private readonly cardAccounts: CardAccountsOfEntity,
    private readonly creditors: CreditorAccountOf,
  ) {
    super();
  }

  async of(legalEntityId: string): Promise<EntityPaymentMethods | null> {
    const [creditor, accounts] = await Promise.all([
      this.creditors.of(legalEntityId),
      this.cardAccounts.of(legalEntityId),
    ]);
    if (creditor === null) {
      return null;
    }
    return {
      card: { available: accounts.length > 0, accounts },
      transfer: { available: creditor.missingToCollect.length === 0 },
    };
  }
}
