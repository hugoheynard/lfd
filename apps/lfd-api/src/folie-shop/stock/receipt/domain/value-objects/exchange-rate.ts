import { addDays } from "@lfd/contracts";

import {
  ExchangeRateMissingError,
  InvalidExchangeRateError,
  InvalidRateDayError,
  InvalidRateSourceError,
} from "../errors/receipt-errors.js";

/** La devise de tenue du stock : elle n'a pas de taux. */
export const EURO = "EUR";
/** Un taux se garde en millionièmes : six décimales, celles d'un cours de banque. */
export const RATE_SCALE = 1_000_000n;
const DECIMALS = 6;
const RATE_SHAPE = /^\d{1,7}(?:[.,]\d{1,6})?$/u;
const SOURCE_MAX_LENGTH = 120;
const DAY_SHAPE = /^\d{4}-\d{2}-\d{2}$/u;

export interface ExchangeRateSnapshot {
  readonly currencyCode: string;
  /** Combien d'unités de la devise valent un euro, en millionièmes. */
  readonly perEuroMicros: bigint;
  /** Le jour de Paris du cours. */
  readonly ratedOn: string;
  readonly source: string;
}

/**
 * **Le taux d'une devise pour une réception** (`plan-stock.md`, § 4.6), dans
 * le sens où la banque l'affiche : 1 euro = 1,0832 dollar. Un entier en
 * millionièmes, jamais un flottant : la conversion reste exacte jusqu'à son
 * unique arrondi.
 */
export class ExchangeRate {
  private constructor(private readonly state: ExchangeRateSnapshot) {}

  /** @throws {InvalidExchangeRateError | InvalidRateDayError | InvalidRateSourceError} */
  static of(input: {
    readonly currencyCode: string;
    readonly perEuro: string;
    readonly ratedOn: string;
    readonly source: string;
    readonly today: string;
  }): ExchangeRate {
    const source = input.source.trim();
    if (source.length === 0 || source.length > SOURCE_MAX_LENGTH) {
      throw new InvalidRateSourceError(SOURCE_MAX_LENGTH);
    }
    return new ExchangeRate({
      currencyCode: input.currencyCode,
      perEuroMicros: microsOf(input.perEuro),
      ratedOn: ratedDay(input.ratedOn, input.today),
      source,
    });
  }

  static rehydrate(snapshot: ExchangeRateSnapshot): ExchangeRate {
    return new ExchangeRate(snapshot);
  }

  get currencyCode(): string {
    return this.state.currencyCode;
  }

  get perEuroMicros(): bigint {
    return this.state.perEuroMicros;
  }

  equals(other: ExchangeRate): boolean {
    return (
      this.state.currencyCode === other.state.currencyCode &&
      this.state.perEuroMicros === other.state.perEuroMicros &&
      this.state.ratedOn === other.state.ratedOn &&
      this.state.source === other.state.source
    );
  }

  toPersistence(): ExchangeRateSnapshot {
    return this.state;
  }
}

/**
 * Le taux figé d'une devise parmi ceux d'une réception ; l'euro vaut un.
 *
 * @throws {ExchangeRateMissingError} la devise n'a pas de taux.
 */
export function perEuroMicrosOf(
  currencyCode: string,
  rates: readonly Pick<ExchangeRateSnapshot, "currencyCode" | "perEuroMicros">[],
): bigint {
  if (currencyCode === EURO) {
    return RATE_SCALE;
  }
  const rate = rates.find((candidate) => candidate.currencyCode === currencyCode);
  if (rate === undefined) {
    throw new ExchangeRateMissingError([currencyCode]);
  }
  return rate.perEuroMicros;
}

/** Le taux en décimal, tel qu'on l'a saisi, sans les zéros de fin. */
export function rateText(perEuroMicros: bigint): string {
  const decimals = String(perEuroMicros % RATE_SCALE)
    .padStart(DECIMALS, "0")
    .replace(/0+$/u, "");
  const whole = String(perEuroMicros / RATE_SCALE);
  return decimals === "" ? whole : `${whole}.${decimals}`;
}

/**
 * Un taux écrit comme la banque l'affiche, en millionièmes.
 *
 * @throws {InvalidExchangeRateError}
 */
export function microsOf(value: string): bigint {
  const text = value.trim();
  if (!RATE_SHAPE.test(text)) {
    throw new InvalidExchangeRateError(value);
  }
  const [whole = "0", decimals = ""] = text.split(/[.,]/u);
  const micros = BigInt(whole) * RATE_SCALE + BigInt(decimals.padEnd(DECIMALS, "0"));
  if (micros === 0n) {
    throw new InvalidExchangeRateError(value);
  }
  return micros;
}

function ratedDay(value: string, today: string): string {
  const day = value.trim();
  if (!DAY_SHAPE.test(day) || addDays(day, 0) !== day || day > today) {
    throw new InvalidRateDayError(value);
  }
  return day;
}
