/** Le découpage d'un RIB français, tel que les banques l'impriment. */
export interface FrenchBankAccount {
  readonly bankCode: string;
  readonly branchCode: string;
  readonly accountNumber: string;
  readonly key: string;
}

/** `FR` + clé IBAN (2) + banque (5) + guichet (5) + compte (11) + clé RIB (2). */
const FRENCH_IBAN = /^FR\d{2}(\d{5})(\d{5})([0-9A-Z]{11})(\d{2})$/u;

/**
 * Le RIB que contient un IBAN français ; `null` pour un compte étranger, dont le
 * découpage n'est pas celui-là : l'IBAN et le BIC suffisent alors.
 */
export function frenchBankAccountOf(iban: string): FrenchBankAccount | null {
  const parts = FRENCH_IBAN.exec(iban.replace(/\s/gu, "").toUpperCase());
  if (parts === null) {
    return null;
  }
  const [, bankCode = "", branchCode = "", accountNumber = "", key = ""] = parts;
  return { bankCode, branchCode, accountNumber, key };
}
