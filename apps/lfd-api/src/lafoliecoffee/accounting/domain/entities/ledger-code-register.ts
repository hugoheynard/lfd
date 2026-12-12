import {
  LedgerCodeTakenError,
  PayerAlreadyHasLedgerCodeError,
} from "../errors/ledger-account-errors.js";
import { LedgerCode } from "../value-objects/ledger-code.js";

/**
 * Qui porte le code : une société de l'annuaire, ou un acheteur ponctuel
 * (`plan-facture-libre.md`, § 2.10). Des VALEURS écrites
 * (`payer_ledger_account.payer_kind`).
 */
export type LedgerPayerKind = "company" | "one_off";

/** Le client, tel que sa plus ancienne facture le nomme. */
export interface LedgerPayer {
  readonly payerCompanyId: string;
  readonly payerKind: LedgerPayerKind;
  readonly legalName: string;
  /** `null` : un particulier, qui n'a pas de SIREN — jamais une société. */
  readonly siren: string | null;
}

/** Un code figé, avec ce dont il est tiré. */
export interface LedgerAccount extends LedgerPayer {
  readonly code: string;
}

/**
 * **Le registre des codes comptables** : un client a un code au plus, un code
 * n'a qu'un client, et rien de ce qui est inscrit ne change. Le registre ne
 * porte donc aucun geste pour modifier ou retirer.
 */
export class LedgerCodeRegister {
  private readonly additions: LedgerAccount[] = [];

  private constructor(
    private readonly byPayer: Map<string, LedgerAccount>,
    private readonly byCode: Map<string, LedgerAccount>,
  ) {}

  static of(accounts: readonly LedgerAccount[]): LedgerCodeRegister {
    return new LedgerCodeRegister(
      new Map(accounts.map((account) => [account.payerCompanyId, account])),
      new Map(accounts.map((account) => [account.code, account])),
    );
  }

  /** Les clients sans code, dans l'ordre reçu, chacun avec un code libre ou `null`. */
  proposalsFor(
    payers: readonly LedgerPayer[],
  ): readonly { readonly payer: LedgerPayer; readonly code: string | null }[] {
    const taken = new Set(this.byCode.keys());
    return payers
      .filter((payer) => !this.byPayer.has(payer.payerCompanyId))
      .map((payer) => {
        const code = LedgerCode.propose(payer.legalName, taken)?.value ?? null;
        if (code !== null) {
          taken.add(code);
        }
        return { payer, code };
      });
  }

  /**
   * Inscrit le code d'un client, pour toujours.
   *
   * @throws {PayerAlreadyHasLedgerCodeError}
   * @throws {LedgerCodeTakenError}
   */
  assign(payer: LedgerPayer, code: LedgerCode): void {
    const own = this.byPayer.get(payer.payerCompanyId);
    if (own !== undefined) {
      throw new PayerAlreadyHasLedgerCodeError(payer.legalName, own.code);
    }
    const holder = this.byCode.get(code.value);
    if (holder !== undefined) {
      throw new LedgerCodeTakenError(code.value, holder.legalName);
    }
    const account = { ...payer, code: code.value };
    this.byPayer.set(payer.payerCompanyId, account);
    this.byCode.set(code.value, account);
    this.additions.push(account);
  }

  /** Ce que ce chargement a inscrit, et que le dépôt écrit. */
  get added(): readonly LedgerAccount[] {
    return this.additions;
  }
}
