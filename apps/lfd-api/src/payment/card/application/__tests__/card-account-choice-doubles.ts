import { DeclaredCardAccountDefaults } from "../../../../platform/config/card-accounts.js";
import type { CardProviders } from "../../domain/ports/card-providers.js";
import {
  type CardAccountLink,
  EntityCardAccountsReader,
} from "../../domain/ports/entity-card-accounts.reader.js";
import { SubjectCardAccountsReader } from "../../domain/ports/subject-card-accounts.reader.js";
import { CardAccountChoice } from "../card-account-choice.js";
import type { InMemoryCardPayments } from "./card-payment-doubles.js";

/** Les rattachements compte → société, posés par le test. */
export class StaticEntityCardAccounts extends EntityCardAccountsReader {
  constructor(private readonly byEntity: Readonly<Record<string, readonly string[]>> = {}) {
    super();
  }

  accountsOf(legalEntityId: string): Promise<readonly string[]> {
    return Promise.resolve(this.byEntity[legalEntityId] ?? []);
  }

  links(): Promise<readonly CardAccountLink[]> {
    return Promise.resolve([]);
  }
}

/**
 * Le compte d'un sujet lu sur les lignes du dépôt doublé — sans rien noter dans
 * la chronologie : ce n'est pas un geste de l'ordre éprouvé.
 */
export class InMemorySubjectCardAccounts extends SubjectCardAccountsReader {
  constructor(private readonly payments: InMemoryCardPayments) {
    super();
  }

  ofIntent(subjectType: string, subjectId: string, providerRef: string): Promise<string | null> {
    const row = [...this.payments.rows.values()].find(
      (payment) =>
        payment.subject.type === subjectType &&
        payment.subject.id === subjectId &&
        payment.providerRef === providerRef,
    );
    return Promise.resolve(row?.account.name ?? null);
  }

  latestOf(subjectType: string, subjectId: string): Promise<string | null> {
    const rows = [...this.payments.rows.values()]
      .filter((payment) => payment.subject.type === subjectType && payment.subject.id === subjectId)
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
    return Promise.resolve(rows[0]?.account.name ?? null);
  }
}

/** Le choix de La Folie Coffee (`order → lfc-stripe`), sur les lignes du dépôt doublé. */
export function orderAccountChoice(
  providers: CardProviders,
  payments: InMemoryCardPayments,
  linked: Readonly<Record<string, readonly string[]>> = {},
): CardAccountChoice {
  return new CardAccountChoice(
    new DeclaredCardAccountDefaults({ order: "lfc-stripe" }),
    providers,
    new StaticEntityCardAccounts(linked),
    new InMemorySubjectCardAccounts(payments),
  );
}
