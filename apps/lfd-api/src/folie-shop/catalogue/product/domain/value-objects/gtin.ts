import { InvalidGtinError } from "../errors/detail-errors.js";

/** Les longueurs d'un GTIN : GTIN-8 (EAN-8), GTIN-12 (UPC-A), GTIN-13 (EAN-13), GTIN-14. */
const GTIN_LENGTHS: ReadonlySet<number> = new Set([8, 12, 13, 14]);
const KEY_LENGTH = 14;
const DIGITS = /^\d+$/u;
const MODULUS = 10;
const ODD_WEIGHT = 3;

/**
 * **Un code-barres GS1** (`plan-catalogue.md`, § 5.5) : 8, 12, 13 ou 14
 * chiffres, la clé de contrôle (le dernier chiffre) juste.
 *
 * Rangé **tel que saisi** : un EAN-13 reste un EAN-13, on ne le bourre pas à
 * 14 chiffres — c'est ce qu'on lit sous le code-barres et ce qu'un
 * transporteur attend. Mais un UPC-A `036000291452` et l'EAN-13
 * `0036000291452` sont le MÊME article : la comparaison passe par `key`, le
 * GTIN complété de zéros à gauche jusqu'à 14 chiffres (la forme GTIN-14 que
 * GS1 définit), et c'est elle que la base tient unique.
 */
export class Gtin {
  private constructor(readonly value: string) {}

  /** @throws {InvalidGtinError} autre chose que 8, 12, 13 ou 14 chiffres, ou une clé fausse. */
  static of(raw: string): Gtin {
    const refusal = refusalOf(raw);
    if (refusal !== null) {
      throw new InvalidGtinError(raw, refusal);
    }
    return new Gtin(raw);
  }

  /** Un code lu à la douchette ; `null` s'il n'est pas un code-barres GS1 juste. */
  static read(raw: string): Gtin | null {
    return refusalOf(raw) === null ? new Gtin(raw) : null;
  }

  /** La forme GTIN-14 : la clé d'identité, celle que la base tient unique. */
  get key(): string {
    return this.value.padStart(KEY_LENGTH, "0");
  }

  equals(other: Gtin): boolean {
    return this.key === other.key;
  }
}

/** Pourquoi `raw` n'est pas un code-barres GS1 ; `null` : il en est un. */
function refusalOf(raw: string): "form" | "check_digit" | "zeros" | null {
  if (!DIGITS.test(raw) || !GTIN_LENGTHS.has(raw.length)) {
    return "form";
  }
  if (checkDigit(raw.slice(0, -1)) !== Number(raw.slice(-1))) {
    return "check_digit";
  }
  // Un code fait de zéros a une clé juste, mais GS1 ne l'attribue à aucun
  // article : c'est un code-barres de remplissage, et tous se confondent.
  return /^0+$/u.test(raw) ? "zeros" : null;
}

/**
 * La clé GS1 (modulo 10) : en partant du chiffre le plus à droite, poids 3
 * puis 1 en alternance ; la clé complète la somme à la dizaine supérieure.
 */
function checkDigit(body: string): number {
  let sum = 0;
  [...body].reverse().forEach((digit, index) => {
    sum += Number(digit) * (index % 2 === 0 ? ODD_WEIGHT : 1);
  });
  return (MODULUS - (sum % MODULUS)) % MODULUS;
}
