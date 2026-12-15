import { InvalidBinCodeError } from "../errors/location-errors.js";

const BIN_CODE = /^[A-Z0-9][A-Z0-9._/-]*$/u;
const BIN_CODE_MAX_LENGTH = 32;

/** Les adresses de naissance : une par emplacement physique, la quarantaine et le transit ont la leur. */
export const FOUNDING_BIN_CODES = {
  general: "GENERAL",
  quarantine: "QUARANTAINE",
  transit: "TRANSIT",
} as const;

/**
 * Le code d'une **adresse** (`A-03-2`), en texte normalisé : sans espaces
 * autour, en majuscules (`plan-stock.md`, § 5.2). La base tient la même forme
 * (`stock_bin_code_normalized`) et l'unicité dans l'emplacement.
 *
 * @throws {InvalidBinCodeError} vide, trop long, ou un caractère hors des lettres, chiffres et `. _ / -`.
 */
export function binCode(input: string): string {
  const code = input.trim().toUpperCase();
  if (code.length > BIN_CODE_MAX_LENGTH || !BIN_CODE.test(code)) {
    throw new InvalidBinCodeError(input);
  }
  return code;
}
