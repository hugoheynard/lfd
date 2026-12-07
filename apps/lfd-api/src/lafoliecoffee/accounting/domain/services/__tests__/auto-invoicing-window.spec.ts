import { InvoicingCalendar } from "../invoicing-calendar.js";
import { attemptableAfterEnabling, nextInvoicingMoment } from "../auto-invoicing-window.js";
import { defaultModes, paris } from "./billing-mode-fixtures.js";

/**
 * Pas de rattrapage de l'avant-allumage : une clôture ne part toute seule que
 * si son émission (23h55 la veille, à Paris) tombe après l'allumage. Les dates
 * sont le sujet et ne se comparent qu'entre elles.
 */

const OCT_1 = paris("2026-10-01");
const NOV_1 = paris("2026-11-01");
const DEC_1 = paris("2026-12-01");

describe("attemptableAfterEnabling", () => {
  it("allumé à 23h50 la veille d'une clôture : elle part", () => {
    expect(attemptableAfterEnabling([OCT_1], paris("2026-09-30", "23:50"))).toEqual([OCT_1]);
  });

  it("allumé à 23h56 la veille : l'émission est passée, la clôture reste au bouton", () => {
    expect(attemptableAfterEnabling([OCT_1], paris("2026-09-30", "23:56"))).toEqual([]);
  });

  it("allumé à 23h55 pile : l'émission n'est pas APRÈS l'allumage, elle reste au bouton", () => {
    expect(attemptableAfterEnabling([OCT_1], paris("2026-09-30", "23:55"))).toEqual([]);
  });

  it("parmi des clôtures manquées, ne garde que celles d'après l'allumage, dans l'ordre", () => {
    expect(attemptableAfterEnabling([OCT_1, NOV_1, DEC_1], paris("2026-10-15", "10:00"))).toEqual([
      NOV_1,
      DEC_1,
    ]);
  });

  it("éteint puis rallumé : les clôtures tombées pendant l'extinction sont filtrées comme les autres", () => {
    // Allumé en septembre, éteint en octobre, rallumé le 2 novembre : seul le nouvel instant compte.
    const relit = paris("2026-11-02", "09:00");

    expect(attemptableAfterEnabling([OCT_1, NOV_1, DEC_1], relit)).toEqual([DEC_1]);
  });
});

describe("nextInvoicingMoment", () => {
  const calendar = InvoicingCalendar.of(defaultModes(), []);

  it("en cours de mois : le 23h55 de la veille de la prochaine clôture", () => {
    expect(nextInvoicingMoment(calendar, paris("2026-10-15", "10:00"))).toEqual(
      paris("2026-10-31", "23:55"),
    );
  });

  it("à 23h54 la veille : celle de minuit, dans une minute", () => {
    expect(nextInvoicingMoment(calendar, paris("2026-10-31", "23:54"))).toEqual(
      paris("2026-10-31", "23:55"),
    );
  });

  it("à 23h56 la veille : celle de minuit est passée, c'est la suivante", () => {
    expect(nextInvoicingMoment(calendar, paris("2026-10-31", "23:56"))).toEqual(
      paris("2026-11-30", "23:55"),
    );
  });
});
