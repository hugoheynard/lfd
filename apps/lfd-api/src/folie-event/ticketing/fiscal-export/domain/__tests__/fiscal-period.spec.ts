import {
  FiscalDayUnreadableError,
  FiscalPeriodReversedError,
  FiscalPeriodTooLongError,
} from "../fiscal-export-errors.js";
import { FiscalPeriod } from "../fiscal-period.js";

describe("FiscalPeriod — des jours de Paris, tous deux compris", () => {
  it("commence à minuit de Paris et finit avant minuit du lendemain du dernier jour", () => {
    const winter = FiscalPeriod.of("2026-01-01", "2026-01-31");
    expect(winter.startsAt.toISOString()).toBe("2025-12-31T23:00:00.000Z");
    expect(winter.endsBefore.toISOString()).toBe("2026-01-31T23:00:00.000Z");

    const summer = FiscalPeriod.of("2026-07-14", "2026-07-14");
    expect(summer.startsAt.toISOString()).toBe("2026-07-13T22:00:00.000Z");
    expect(summer.endsBefore.toISOString()).toBe("2026-07-14T22:00:00.000Z");
  });

  it("admet une année bissextile entière, et refuse au-delà", () => {
    expect(FiscalPeriod.of("2028-01-01", "2028-12-31").to).toBe("2028-12-31");
    expect(() => FiscalPeriod.of("2026-01-01", "2027-01-02")).toThrow(FiscalPeriodTooLongError);
  });

  it("refuse une fin avant le début, et un jour qui n'existe pas", () => {
    expect(() => FiscalPeriod.of("2026-03-02", "2026-03-01")).toThrow(FiscalPeriodReversedError);
    expect(() => FiscalPeriod.of("2026-02-30", "2026-03-01")).toThrow(FiscalDayUnreadableError);
  });
});
