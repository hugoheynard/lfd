import { closureAfter } from "../../domain/services/invoicing-closures.js";
import { InvoicingCalendar } from "../../domain/services/invoicing-calendar.js";
import { defaultModes, paris } from "../../domain/services/__tests__/billing-mode-fixtures.js";
import { cardGroupedPeriodsOf } from "../card-grouped-invoice-periods.js";

/**
 * La période d'une facture carte regroupée, vue par « Mes factures » et la
 * vue de la facture émise (`plan-facture-carte-regroupee.md`, § 8.3). Les
 * dates sont le SUJET et ne se comparent qu'entre elles.
 */

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;
const ENTITY = "le_1";
const WEEKLY = "c_week";
const CALENDAR = InvoicingCalendar.of(defaultModes(), [
  {
    payerCompanyId: WEEKLY,
    segments: [
      { effectiveFrom: paris("2026-08-01"), mode: "weekly", writtenAt: paris("2026-08-01") },
    ],
  },
]);

function calendarOf(legalEntityId: string): InvoicingCalendar | undefined {
  return legalEntityId === ENTITY ? CALENDAR : undefined;
}

describe("cardGroupedPeriodsOf", () => {
  it("rend la semaine du payeur hebdomadaire qui se ferme à la clôture de l'issue", () => {
    const closesAt = closureAfter(paris("2026-10-07"), CALENDAR.timelineOf(WEEKLY));
    const expected = CALENDAR.payerPeriodOf(WEEKLY, closesAt);

    const periods = cardGroupedPeriodsOf(
      [
        {
          invoiceId: "inv_1",
          legalEntityId: ENTITY,
          payerCompanyId: WEEKLY,
          periodClosesAt: closesAt,
        },
      ],
      calendarOf,
    );

    expect(periods.get("inv_1")).toEqual(expected);
    expect(expected.closesAt).toEqual(closesAt);
    // Une semaine, pas le mois de l'entité : le calendrier DU PAYEUR fait foi.
    expect(closesAt.getTime() - expected.startsAt.getTime()).toBeLessThanOrEqual(WEEK_MS);
  });

  it("laisse sans période une facture dont l'entité n'a pas de calendrier lu", () => {
    const periods = cardGroupedPeriodsOf(
      [
        {
          invoiceId: "inv_2",
          legalEntityId: "le_inconnue",
          payerCompanyId: WEEKLY,
          periodClosesAt: paris("2026-10-12"),
        },
      ],
      calendarOf,
    );

    expect(periods.size).toBe(0);
  });
});
