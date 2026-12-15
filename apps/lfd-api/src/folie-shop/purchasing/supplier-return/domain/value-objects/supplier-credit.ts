import type { ReturnCredit, ReturnSettlement } from "../../../../stock/channels/index.js";
import { CurrencyCode } from "../../../shared/domain/currency-code.js";
import { isIssuedDay } from "../../../shared/domain/issued-day.js";
import {
  CreditRateMissingError,
  CreditRateOnEuroError,
  InvalidCreditAmountError,
  InvalidCreditDayError,
  InvalidCreditNumberError,
} from "../errors/supplier-return-errors.js";

const EURO = "EUR";
const NUMBER_MAX_LENGTH = 64;
/** Dix millions de dollars : sa valeur reste dans les entiers de la base. */
export const CREDIT_AMOUNT_MAX = 1_000_000_000;

export interface SupplierCreditInput {
  readonly number: string;
  /** Le jour que porte l'avoir, `AAAA-MM-JJ`. */
  readonly issuedOn: string;
  readonly currencyCode: string;
  /** En unité mineure de la devise. */
  readonly amountMinor: number;
  /** Combien d'unités de la devise valent un euro ; `null` pour l'euro. */
  readonly perEuro: string | null;
}

/** L'avoir tel qu'il est écrit, converti au taux figé. */
export interface SupplierCreditSnapshot {
  readonly number: string;
  readonly issuedOn: string;
  readonly currencyCode: string;
  readonly amountMinor: number;
  readonly perEuroMicros: bigint;
  readonly valueMillicents: bigint;
}

/**
 * **L'avoir d'un fournisseur** (`plan-stock.md`, § 4.8) : un document distinct
 * de la facture. Il se rapproche d'un retour, jamais d'une commande : il ne
 * baisse pas le facturé, et ne revalorise pas le stock.
 */
export class SupplierCredit {
  private constructor(private readonly state: SupplierCreditInput) {}

  /**
   * @param today le jour de Paris du geste.
   * @throws {InvalidCreditNumberError | InvalidCreditDayError | InvalidCreditAmountError}
   * @throws {UnknownCurrencyError | CreditRateMissingError | CreditRateOnEuroError}
   */
  static of(input: SupplierCreditInput, today: string): SupplierCredit {
    const number = input.number.trim();
    if (number.length === 0 || number.length > NUMBER_MAX_LENGTH) {
      throw new InvalidCreditNumberError(NUMBER_MAX_LENGTH);
    }
    const issuedOn = input.issuedOn.trim();
    if (!isIssuedDay(issuedOn, today)) {
      throw new InvalidCreditDayError(input.issuedOn);
    }
    const { amountMinor } = input;
    if (!Number.isInteger(amountMinor) || amountMinor < 1 || amountMinor > CREDIT_AMOUNT_MAX) {
      throw new InvalidCreditAmountError(amountMinor, CREDIT_AMOUNT_MAX);
    }
    const currencyCode = CurrencyCode.of(input.currencyCode).code;
    const perEuro = rateOf(currencyCode, input.perEuro);
    return new SupplierCredit({ number, issuedOn, currencyCode, amountMinor, perEuro });
  }

  get number(): string {
    return this.state.number;
  }

  /** Ce que le stock convertit et compare à la valeur sortie. */
  get toConvert(): ReturnCredit {
    const { amountMinor, perEuro, currencyCode } = this.state;
    return { amountMinor, perEuro, currencyExponent: CurrencyCode.of(currencyCode).exponent };
  }

  /** @param settlement la conversion que le stock a faite et employée. */
  settled(settlement: ReturnSettlement): SupplierCreditSnapshot {
    const { number, issuedOn, currencyCode, amountMinor } = this.state;
    return {
      ...{ number, issuedOn, currencyCode, amountMinor },
      perEuroMicros: settlement.perEuroMicros,
      valueMillicents: settlement.creditMillicents,
    };
  }
}

/** Sa forme se refuse au stock, qui tient la règle des taux. */
function rateOf(currencyCode: string, perEuro: string | null): string | null {
  const rate = perEuro?.trim() ?? "";
  if (currencyCode === EURO) {
    if (rate.length > 0) {
      throw new CreditRateOnEuroError();
    }
    return null;
  }
  if (rate.length === 0) {
    throw new CreditRateMissingError(currencyCode);
  }
  return rate;
}
