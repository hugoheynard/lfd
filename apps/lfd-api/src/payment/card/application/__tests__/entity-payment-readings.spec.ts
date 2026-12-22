import {
  CreditorAccountOf,
  type CreditorAccountView,
} from "../../../../legal-entities/channels/readings/creditor-account-of.js";
import { CardAccountUnavailableError } from "../../domain/errors/card-payment-errors.js";
import type { CardProvider } from "../../domain/ports/card-provider.js";
import { CardProviders } from "../../domain/ports/card-providers.js";
import {
  type CardAccountLink,
  EntityCardAccountsReader,
} from "../../domain/ports/entity-card-accounts.reader.js";
import { PaymentAccount } from "../../domain/value-objects/payment-account.js";
import {
  BlockCardAccountsOfEntity,
  BlockPaymentMethodsOfEntity,
} from "../entity-payment-readings.js";

const ARCS = "le-arcs";
const VAL = "le-val";

/** Les comptes instanciés : ceux dont les trois secrets sont posés. */
class ReadyAccounts extends CardProviders {
  constructor(private readonly ready: readonly string[]) {
    super();
  }

  forAccount(account: PaymentAccount): CardProvider {
    throw new CardAccountUnavailableError(account.name);
  }

  accounts(): readonly PaymentAccount[] {
    return this.ready.map((name) => PaymentAccount.of(name));
  }
}

class Linked extends EntityCardAccountsReader {
  constructor(private readonly byEntity: Readonly<Record<string, readonly string[]>>) {
    super();
  }

  accountsOf(legalEntityId: string): Promise<readonly string[]> {
    return Promise.resolve(this.byEntity[legalEntityId] ?? []);
  }

  links(): Promise<readonly CardAccountLink[]> {
    return Promise.resolve([]);
  }
}

class Creditors extends CreditorAccountOf {
  constructor(private readonly missing: Readonly<Record<string, readonly string[]>>) {
    super();
  }

  of(legalEntityId: string): Promise<CreditorAccountView | null> {
    const missing = this.missing[legalEntityId];
    if (missing === undefined) {
      return Promise.resolve(null);
    }
    return Promise.resolve({
      legalEntityId,
      ics: null,
      creditorIban: null,
      creditorBic: null,
      accountHolder: null,
      accountAddressLines: null,
      missingToCollect: missing,
    });
  }
}

describe("CardAccountsOfEntity — les comptes prêts d'une société", () => {
  it("ne rend que les comptes rattachés dont les secrets sont posés", async () => {
    const reading = new BlockCardAccountsOfEntity(
      new Linked({ [ARCS]: ["lfc-neuf", "lfc-stripe"] }),
      new ReadyAccounts(["lfc-stripe"]),
    );

    expect(await reading.of(ARCS)).toEqual(["lfc-stripe"]);
    expect(await reading.of(VAL)).toEqual([]);
  });
});

describe("PaymentMethodsOfEntity — les moyens d'une société", () => {
  const cardAccounts = new BlockCardAccountsOfEntity(
    new Linked({ [ARCS]: ["lfc-stripe"] }),
    new ReadyAccounts(["lfc-stripe"]),
  );

  it("la carte par les comptes prêts, le virement par un compte créancier complet", async () => {
    const reading = new BlockPaymentMethodsOfEntity(cardAccounts, new Creditors({ [ARCS]: [] }));

    expect(await reading.of(ARCS)).toEqual({
      card: { available: true, accounts: ["lfc-stripe"] },
      transfer: { available: true },
    });
  });

  it("ni carte ni virement pour une société sans compte ni créancier confirmé", async () => {
    const reading = new BlockPaymentMethodsOfEntity(
      cardAccounts,
      new Creditors({ [VAL]: ["l'IBAN du compte créancier"] }),
    );

    expect(await reading.of(VAL)).toEqual({
      card: { available: false, accounts: [] },
      transfer: { available: false },
    });
  });

  it("rend null pour une société inconnue", async () => {
    const reading = new BlockPaymentMethodsOfEntity(cardAccounts, new Creditors({}));

    expect(await reading.of("le-nulle-part")).toBeNull();
  });
});
