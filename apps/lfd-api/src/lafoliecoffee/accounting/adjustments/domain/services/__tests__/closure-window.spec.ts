import { InvoicingCalendar } from "../../../../domain/services/invoicing-calendar.js";
import {
  defaultModes,
  paris,
} from "../../../../domain/services/__tests__/billing-mode-fixtures.js";
import { closuresInWindow, nextPayerClosure } from "../closure-window.js";

/** Les clôtures sont le SUJET : elles ne se comparent qu'entre elles. */
const calendar = InvoicingCalendar.of(defaultModes(), []);

describe("closuresInWindow — les clôtures d'une fenêtre", () => {
  it("les clôtures du mensuel dans [from, to[, la plus ancienne d'abord", () => {
    const window = closuresInWindow(calendar, paris("2026-03-01"), paris("2026-06-01"), 12);

    expect(window).toEqual({
      closures: [paris("2026-03-01"), paris("2026-04-01"), paris("2026-05-01")],
      truncated: false,
    });
  });

  it("au plus `max`, et le dit", () => {
    const window = closuresInWindow(calendar, paris("2026-01-01"), paris("2027-06-01"), 12);

    expect(window.closures).toHaveLength(12);
    expect(window.truncated).toBe(true);
  });

  it("une fenêtre sans clôture n'en rend aucune", () => {
    expect(closuresInWindow(calendar, paris("2026-03-02"), paris("2026-03-20"), 12)).toEqual({
      closures: [],
      truncated: false,
    });
  });
});

describe("nextPayerClosure — la clôture suivante du payeur", () => {
  it("pour un payeur au mensuel : le 1er suivant", () => {
    expect(nextPayerClosure(calendar, "c_port", paris("2026-03-01"))).toEqual(paris("2026-04-01"));
  });
});
