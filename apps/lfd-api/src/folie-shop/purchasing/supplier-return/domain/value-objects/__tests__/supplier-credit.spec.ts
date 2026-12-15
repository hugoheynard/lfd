import { UnknownCurrencyError } from "../../../../shared/domain/purchasing-shared-errors.js";
import {
  CreditRateMissingError,
  CreditRateOnEuroError,
  InvalidCreditAmountError,
  InvalidCreditDayError,
  InvalidCreditNumberError,
} from "../../errors/supplier-return-errors.js";
import { CREDIT_AMOUNT_MAX, SupplierCredit, type SupplierCreditInput } from "../supplier-credit.js";

const TODAY = "2000-03-01";
const credit = (input: Partial<SupplierCreditInput> = {}) =>
  SupplierCredit.of(
    {
      ...{ number: " AV-12 ", issuedOn: TODAY, currencyCode: "usd", amountMinor: 1_250 },
      perEuro: " 1,0832 ",
      ...input,
    },
    TODAY,
  );

describe("SupplierCredit", () => {
  it("nettoie ce qu'on recopie, et dit au stock quoi convertir", () => {
    expect(credit().number).toBe("AV-12");
    expect(credit().toConvert).toEqual({
      ...{ amountMinor: 1_250, currencyExponent: 2, perEuro: "1,0832" },
    });
    expect(credit({ currencyCode: "JPY" }).toConvert.currencyExponent).toBe(0);
  });

  it("garde la conversion que le stock a employée", () => {
    const settled = credit().settled({ perEuroMicros: 1_083_200n, creditMillicents: 1_153_988n });
    expect(settled).toEqual({
      ...{ number: "AV-12", issuedOn: TODAY, currencyCode: "USD", amountMinor: 1_250 },
      ...{ perEuroMicros: 1_083_200n, valueMillicents: 1_153_988n },
    });
  });

  it("une devise demande son taux, l'euro n'en a pas", () => {
    expect(() => credit({ perEuro: null })).toThrow(CreditRateMissingError);
    expect(() => credit({ perEuro: " " })).toThrow(/USD/);
    expect(() => credit({ currencyCode: "EUR" })).toThrow(CreditRateOnEuroError);
    expect(credit({ currencyCode: "EUR", perEuro: null }).toConvert.perEuro).toBeNull();
  });

  it.each([0, -1, 1.5, CREDIT_AMOUNT_MAX + 1])("refuse le montant %s", (amountMinor) => {
    expect(() => credit({ amountMinor })).toThrow(InvalidCreditAmountError);
  });

  it("refuse un numéro vide, un jour à venir ou impossible, une devise inconnue", () => {
    expect(() => credit({ number: " " })).toThrow(InvalidCreditNumberError);
    expect(() => credit({ number: "x".repeat(65) })).toThrow(InvalidCreditNumberError);
    expect(() => credit({ issuedOn: "2000-03-03" })).toThrow(InvalidCreditDayError);
    expect(() => credit({ issuedOn: "2000-02-31" })).toThrow(InvalidCreditDayError);
    expect(() => credit({ currencyCode: "ZZZ" })).toThrow(UnknownCurrencyError);
  });
});
