import {
  CreditorIdentifierIsImmutableError,
  CreditorIdentityIsFrozenError,
  PendingCreditorAccountGoneError,
} from "../errors/creditor-errors.js";
import type { CreditorAccount } from "../value-objects/creditor-account.js";
import { CreditorIdentifier } from "../value-objects/creditor-identifier.js";
import type { Iban } from "../value-objects/iban.js";
import {
  type CreditorAccountProposal,
  PendingCreditorAccount,
} from "../value-objects/pending-creditor-account.js";
import {
  accountOfColumns,
  type CreditorColumns,
  type CreditorFallback,
  pendingColumnsOf,
  pendingOfColumns,
} from "./creditor-columns.js";

/**
 * **Le créancier de l'entité** — ICS, compte où l'argent arrive, compte
 * proposé en attente, gel du titulaire.
 *
 * Une partie de l'agrégat `LegalEntity`, jamais un agrégat à part : il vit sur
 * la même ligne et sous la **même version** que la société, parce que le gel
 * du titulaire ne tient que si la frappe d'un mandat et un changement de
 * compte se sérialisent (`plan-legal-entities.md`, § 4.2). Il ne s'écrit que
 * par `LegalEntityRepository.save`.
 *
 * Deux règles de durée que rien d'autre ne tient :
 *
 * - **l'ICS ne se remplace pas** : il est imprimé sur chaque mandat signé ;
 * - **après le premier mandat, le titulaire et l'adresse du compte sont
 *   gelés** : le débiteur a autorisé CE créancier-là. L'IBAN et le BIC restent
 *   libres — aucun mandat ne les porte.
 */
export class EntityCreditor {
  private constructor(
    private icsValue: CreditorIdentifier | null,
    private accountValue: CreditorAccount | null,
    private pendingValue: PendingCreditorAccount | null,
    private readonly firstMandateIssuedAtValue: Date | null,
  ) {}

  /** Le créancier d'une entité qu'on vient de déclarer : rien, et aucun mandat. */
  static none(): EntityCreditor {
    return new EntityCreditor(null, null, null, null);
  }

  /** Reconstruit le créancier depuis ses colonnes ; les VO revalident. */
  static reconstitute(columns: CreditorColumns, fallback: CreditorFallback): EntityCreditor {
    return new EntityCreditor(
      columns.ics === null ? null : CreditorIdentifier.create(columns.ics),
      accountOfColumns(columns, fallback),
      pendingOfColumns(columns),
      columns.firstMandateIssuedAt,
    );
  }

  /** L'ICS attribué, ou `null` tant que la Banque de France ne l'a pas donné. */
  get ics(): CreditorIdentifier | null {
    return this.icsValue;
  }

  /** Le compte tel qu'il est recopié du RIB, ou `null`. */
  get account(): CreditorAccount | null {
    return this.accountValue;
  }

  /** La proposition en attente de confirmation, ou `null`. */
  get pending(): PendingCreditorAccount | null {
    return this.pendingValue;
  }

  /** Le créancier imprimé est-il gelé ? Un mandat a-t-il déjà été frappé ? */
  get identityFrozen(): boolean {
    return this.firstMandateIssuedAtValue !== null;
  }

  /**
   * Attribue l'ICS, une seule fois : le même rejoué ne change rien.
   *
   * @returns `false` quand cet ICS était déjà attribué.
   * @throws {CreditorIdentifierIsImmutableError} un autre ICS est déjà en place.
   */
  assignIdentifier(ics: CreditorIdentifier): boolean {
    const current = this.icsValue;
    if (current !== null && current.value !== ics.value) {
      throw new CreditorIdentifierIsImmutableError(current.value, ics.value);
    }
    if (current !== null) {
      return false;
    }
    this.icsValue = ics;
    return true;
  }

  /** Ce RIB attend-il déjà sa confirmation — ou, sans proposition, est-il le compte ? */
  alreadyHolds(account: CreditorAccount): boolean {
    const pending = this.pendingValue;
    if (pending !== null) {
      return pending.account.equals(account);
    }
    return this.accountValue?.equals(account) === true;
  }

  /**
   * La première saisie est immédiate, les suivantes deviennent une proposition
   * qui attend un second membre (et remplace celle qui attendait).
   *
   * @returns la proposition en attente, ou `null` si le compte est pris tout de suite.
   * @throws {CreditorIdentityIsFrozenError} un mandat existe et le titulaire change.
   */
  setAccount(
    account: CreditorAccount,
    proposal: CreditorAccountProposal,
  ): PendingCreditorAccount | null {
    this.assertIdentityKept(account);
    if (this.accountValue === null) {
      this.accountValue = account;
      return null;
    }
    const pending = PendingCreditorAccount.propose(account, proposal);
    this.pendingValue = pending;
    return pending;
  }

  /**
   * Confirme la proposition désignée : elle devient LE compte. Refusée si elle
   * n'attend plus, si le confirmateur en est l'auteur, si l'IBAN ressaisi
   * diffère, ou si un mandat a été frappé depuis et qu'elle change le titulaire.
   */
  confirm(pendingId: string, retypedIban: Iban, confirmerStaffId: string): PendingCreditorAccount {
    const pending = this.requirePending(pendingId);
    pending.assertConfirmableBy(pendingId, retypedIban, confirmerStaffId);
    this.assertIdentityKept(pending.account);
    this.accountValue = pending.account;
    this.pendingValue = null;
    return pending;
  }

  /**
   * Annule la proposition désignée ; le compte confirmé ne bouge pas.
   *
   * @throws {PendingCreditorAccountGoneError} `pendingId` n'est plus en attente.
   */
  cancelPending(pendingId: string): PendingCreditorAccount {
    const pending = this.requirePending(pendingId);
    this.pendingValue = null;
    return pending;
  }

  /** Ce qui manque au créancier pour encaisser, nommé. */
  missing(): readonly string[] {
    const missing: string[] = [];
    if (this.icsValue === null) {
      missing.push("l'identifiant créancier (ICS)");
    }
    if (this.accountValue === null) {
      missing.push("le compte bancaire de l'entité");
    }
    return missing;
  }

  /** Les colonnes, à écrire telles quelles. */
  toColumns(): CreditorColumns {
    const account = this.accountValue;
    return {
      ics: this.icsValue?.value ?? null,
      creditorIban: account?.iban.value ?? null,
      creditorBic: account?.bic.value ?? null,
      creditorAccountHolder: account?.holder ?? null,
      creditorAccountLine1: account?.address.line1 ?? null,
      creditorAccountLine2: account?.address.line2 ?? null,
      creditorAccountPostalCode: account?.address.postalCode ?? null,
      creditorAccountCity: account?.address.city ?? null,
      creditorAccountCountryCode: account?.address.countryCode ?? null,
      ...pendingColumnsOf(this.pendingValue),
      firstMandateIssuedAt: this.firstMandateIssuedAtValue,
    };
  }

  private requirePending(pendingId: string): PendingCreditorAccount {
    const pending = this.pendingValue;
    if (pending === null) {
      throw new PendingCreditorAccountGoneError(pendingId);
    }
    pending.assertDesignatedBy(pendingId);
    return pending;
  }

  /** @throws {CreditorIdentityIsFrozenError} un mandat existe et le créancier imprimé change. */
  private assertIdentityKept(account: CreditorAccount): void {
    const current = this.accountValue;
    if (
      this.firstMandateIssuedAtValue !== null &&
      current !== null &&
      !current.sameIdentityAs(account)
    ) {
      throw new CreditorIdentityIsFrozenError(current.holder, account.holder);
    }
  }
}
