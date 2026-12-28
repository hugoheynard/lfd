import {
  DuplicateLedgerRateError,
  InvalidLedgerCodeError,
  InvalidLedgerRateError,
} from "./ledger-errors.js";

/** De 1 à 20 lettres majuscules ou chiffres : ce que le logiciel du cabinet importe. */
const LEDGER_CODE = /^[A-Z0-9]{1,20}$/u;

/**
 * Le journal de La Folie Coffee (`ENTITY_VAT_ACCOUNTS.journal` du commerce,
 * vérifié le 2026-12-20) : Folie Event ne l'importe pas, il le refuse.
 */
export const COMMERCE_JOURNAL_CODE = "VE3";

/** Le compte commun des particuliers, par défaut. */
export const DEFAULT_PERSON_ACCOUNT = "FEPART";

/** Le compte commun des sociétés sans compte à elles, par défaut. */
export const DEFAULT_BUSINESS_ACCOUNT = "FEPRO";

/** Le compte d'un taux. */
export interface RateAccount {
  /** En pourcentage tel qu'écrit sur la pièce : `20`, `10`, `5.5`. */
  readonly ratePercent: number;
  readonly account: string;
}

/** @throws {InvalidLedgerCodeError} */
export function ledgerCode(what: string, code: string): string {
  if (!LEDGER_CODE.test(code)) {
    throw new InvalidLedgerCodeError(what, code);
  }
  return code;
}

/** Un taux se compare en centièmes entiers : `5.5` et `5.50` sont le même. */
export function rateKey(ratePercent: number): number {
  return Math.round(ratePercent * 100);
}

/**
 * Une liste de comptes par taux, validée : un taux positif, une fois.
 *
 * @throws {InvalidLedgerRateError}
 * @throws {DuplicateLedgerRateError}
 * @throws {InvalidLedgerCodeError}
 */
export function rateAccounts(
  what: string,
  accounts: readonly RateAccount[],
): readonly RateAccount[] {
  const seen = new Set<number>();
  return accounts.map(({ ratePercent, account }) => {
    if (!Number.isFinite(ratePercent) || ratePercent < 0) {
      throw new InvalidLedgerRateError(ratePercent);
    }
    const key = rateKey(ratePercent);
    if (seen.has(key)) {
      throw new DuplicateLedgerRateError(what, ratePercent);
    }
    seen.add(key);
    return {
      ratePercent,
      account: ledgerCode(`Le compte du taux de ${String(ratePercent)} %`, account),
    };
  });
}

/** Le compte d'un taux, ou `null` s'il n'est pas réglé. */
export function accountForRate(
  accounts: readonly RateAccount[],
  ratePercent: number,
): string | null {
  const key = rateKey(ratePercent);
  return accounts.find((entry) => rateKey(entry.ratePercent) === key)?.account ?? null;
}
