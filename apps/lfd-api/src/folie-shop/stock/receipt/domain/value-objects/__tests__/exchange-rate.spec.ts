import {
  InvalidExchangeRateError,
  InvalidRateDayError,
  InvalidRateSourceError,
} from "../../errors/receipt-errors.js";
import { ExchangeRate, rateText } from "../exchange-rate.js";

/** Des jours comparés entre eux seulement. */
const TODAY = "2000-03-01";
const input = {
  currencyCode: "USD",
  perEuro: "1.0832",
  ratedOn: TODAY,
  source: "BNP",
  today: TODAY,
};

describe("le taux d'une devise", () => {
  it.each([
    ["1.0832", 1_083_200n, "1.0832"],
    ["1,0832", 1_083_200n, "1.0832"],
    [" 163 ", 163_000_000n, "163"],
    ["0.000001", 1n, "0.000001"],
    ["17123.456789", 17_123_456_789n, "17123.456789"],
  ])("lit « %s » sans passer par un flottant", (perEuro, micros, text) => {
    const rate = ExchangeRate.of({ ...input, perEuro });
    expect(rate.perEuroMicros).toBe(micros);
    expect(rateText(rate.perEuroMicros)).toBe(text);
  });

  it.each(["", "0", "0.000000", "-1.2", "1.0832001", "1e3", "abc", "1.", "12345678"])(
    "refuse « %s »",
    (perEuro) => {
      expect(() => ExchangeRate.of({ ...input, perEuro })).toThrow(InvalidExchangeRateError);
    },
  );

  it("refuse un jour à venir, ou qui n'est pas au calendrier", () => {
    for (const ratedOn of ["2000-03-02", "2000-02-31", "1er mars"]) {
      expect(() => ExchangeRate.of({ ...input, ratedOn })).toThrow(InvalidRateDayError);
    }
  });

  it("dit toujours d'où il vient", () => {
    for (const source of ["  ", "x".repeat(121)]) {
      expect(() => ExchangeRate.of({ ...input, source })).toThrow(InvalidRateSourceError);
    }
  });

  it("se compare sur le cours, le jour et la source", () => {
    const rate = ExchangeRate.of(input);
    expect(rate.equals(ExchangeRate.of({ ...input, perEuro: "1,083200" }))).toBe(true);
    expect(rate.equals(ExchangeRate.of({ ...input, source: "BCE" }))).toBe(false);
    expect(rate.equals(ExchangeRate.of({ ...input, ratedOn: "2000-02-29" }))).toBe(false);
  });
});
