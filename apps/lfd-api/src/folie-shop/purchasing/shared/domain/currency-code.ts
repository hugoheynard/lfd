import { UnknownCurrencyError } from "./purchasing-shared-errors.js";
import { ISO_CURRENCY_EXPONENTS } from "./iso-currencies.js";

/**
 * **Une devise** ISO 4217 et son exposant (`plan-stock.md`, § 4.6). Immuable,
 * validée à la construction : une devise sans exposant connu est refusée.
 */
export class CurrencyCode {
  private constructor(
    readonly code: string,
    readonly exponent: number,
  ) {}

  /** Toutes les devises acceptées, par code. */
  static all(): readonly CurrencyCode[] {
    return Object.entries(ISO_CURRENCY_EXPONENTS).map(
      ([code, exponent]) => new CurrencyCode(code, exponent),
    );
  }

  /** @throws {UnknownCurrencyError} le code n'est pas une devise de la liste. */
  static of(value: string): CurrencyCode {
    const code = value.trim().toUpperCase();
    const exponent = Object.hasOwn(ISO_CURRENCY_EXPONENTS, code)
      ? ISO_CURRENCY_EXPONENTS[code]
      : undefined;
    if (exponent === undefined) {
      throw new UnknownCurrencyError(value);
    }
    return new CurrencyCode(code, exponent);
  }
}
