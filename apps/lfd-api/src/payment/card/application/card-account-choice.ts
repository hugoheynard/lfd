import { Injectable } from "@nestjs/common";

import {
  CardAccountDefaults,
  declaredCardAccount,
} from "../../../platform/config/card-accounts.js";
import type { NamedCardAccount } from "../../channels/requests/card-payments.js";
import type { CardSubject } from "../../channels/subjects/index.js";
import {
  CardAccountNotDeclaredError,
  CardAccountNotLinkedToEntityError,
  CardAccountNotReadyError,
} from "../domain/errors/card-account-entity-errors.js";
import { NoCardAccountForSubjectTypeError } from "../domain/errors/card-payment-errors.js";
import type { CardProvider } from "../domain/ports/card-provider.js";
import { CardProviders } from "../domain/ports/card-providers.js";
import { EntityCardAccountsReader } from "../domain/ports/entity-card-accounts.reader.js";
import { SubjectCardAccountsReader } from "../domain/ports/subject-card-accounts.reader.js";
import { PaymentAccount } from "../domain/value-objects/payment-account.js";

/** Le compte qui encaisse un sujet, et son prestataire. */
export interface ChosenCardAccount {
  readonly account: PaymentAccount;
  readonly provider: CardProvider;
}

/**
 * **Choisit le compte qui encaisse un sujet.** Deux moments :
 *
 * - **avant la ligne**, le compte que l'appelant nomme pour une société
 *   (`named`), vérifié rattaché et prêt — sinon le défaut du type de sujet posé
 *   par la racine de composition (`forSubjectType`), le chemin de La Folie
 *   Coffee ;
 * - **après la ligne**, le compte DE LA LIGNE (`forIntent`, `forSubject`) :
 *   un sujet qui a nommé son compte n'a pas de défaut, et un défaut qui change
 *   ne déplace pas un paiement déjà rattaché.
 */
@Injectable()
export class CardAccountChoice {
  constructor(
    private readonly defaults: CardAccountDefaults,
    private readonly providers: CardProviders,
    private readonly entityAccounts: EntityCardAccountsReader,
    private readonly subjectAccounts: SubjectCardAccountsReader,
  ) {}

  /**
   * @throws {NoCardAccountForSubjectTypeError} aucun compte pour ce type.
   * @throws {CardAccountUnavailableError} compte non configuré.
   */
  forSubjectType(subjectType: string): ChosenCardAccount {
    const name = this.defaults.accountFor(subjectType);
    if (name === null) {
      throw new NoCardAccountForSubjectTypeError(subjectType);
    }
    return this.chosen(PaymentAccount.of(name));
  }

  /**
   * Le compte nommé par l'appelant, s'il encaisse pour la société nommée :
   * encaisser pour une société par le compte d'une autre est refusé ici, par le
   * bloc qui encaisse.
   *
   * @throws {CardAccountNotDeclaredError} le compte n'est pas au registre.
   * @throws {CardAccountNotLinkedToEntityError} non rattaché à cette société.
   * @throws {CardAccountNotReadyError} rattaché, mais ses secrets manquent.
   */
  async named(named: NamedCardAccount): Promise<ChosenCardAccount> {
    if (declaredCardAccount(named.account) === null) {
      throw new CardAccountNotDeclaredError(named.account);
    }
    const linked = await this.entityAccounts.accountsOf(named.legalEntityId);
    if (!linked.includes(named.account)) {
      throw new CardAccountNotLinkedToEntityError(named.account, named.legalEntityId);
    }
    const account = PaymentAccount.of(named.account);
    if (!this.providers.accounts().some((ready) => ready.equals(account))) {
      throw new CardAccountNotReadyError(named.account);
    }
    return this.chosen(account);
  }

  /** Le compte de la ligne qui rattache cette intention à ce sujet, ou `null`. */
  async forIntent(subject: CardSubject, providerRef: string): Promise<PaymentAccount | null> {
    const name = await this.subjectAccounts.ofIntent(subject.type, subject.id, providerRef);
    return name === null ? null : PaymentAccount.of(name);
  }

  /**
   * Le compte de la ligne la plus récente du sujet ; sans ligne, le défaut de
   * son type.
   *
   * @throws {NoCardAccountForSubjectTypeError} ni ligne, ni compte pour ce type.
   * @throws {CardAccountUnavailableError} compte non configuré.
   */
  async forSubject(subject: CardSubject): Promise<ChosenCardAccount> {
    const name = await this.subjectAccounts.latestOf(subject.type, subject.id);
    return name === null ? this.forSubjectType(subject.type) : this.chosen(PaymentAccount.of(name));
  }

  private chosen(account: PaymentAccount): ChosenCardAccount {
    return { account, provider: this.providers.forAccount(account) };
  }
}
