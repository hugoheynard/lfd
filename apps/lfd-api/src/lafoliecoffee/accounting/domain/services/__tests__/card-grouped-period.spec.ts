import {
  cardGroupedPeriodClosingAt,
  cardGroupedPeriodContaining,
  type PayerCardGroupingEntry,
} from "../card-grouping-timeline.js";
import { InvoicingCalendar } from "../invoicing-calendar.js";
import { settledDayStart } from "../settled-day.js";
import { defaultModes, paris } from "./billing-mode-fixtures.js";

/**
 * La période regroupée d'un payeur (`plan-facture-carte-regroupee.md`,
 * § 3.1, § 3.4) : la même fonction pour le verdict d'une commande et pour
 * l'émission de la clôture. Les dates sont le SUJET et ne se comparent
 * qu'entre elles.
 */

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;
const PAYER = "c_week";
const CALENDAR = InvoicingCalendar.of(defaultModes(), [
  {
    payerCompanyId: PAYER,
    segments: [
      { effectiveFrom: paris("2026-08-01"), mode: "weekly", writtenAt: paris("2026-08-01") },
    ],
  },
]);

function entry(effectiveFrom: Date, grouping: PayerCardGroupingEntry["grouping"]) {
  return {
    id: effectiveFrom.toISOString(),
    effectiveFrom,
    grouping,
    reason: "motif",
    createdAt: paris("2026-08-01"),
    createdByStaffId: "s",
    cancelledAt: null,
    cancelledByStaffId: null,
  };
}

const GROUPED_SINCE_AUGUST = [entry(paris("2026-08-01"), "per_period")];

describe("cardGroupedPeriodContaining — la période qui attend une commande soldée", () => {
  it("un payeur hebdomadaire regroupé : sa semaine, qui contient le jour de solde", () => {
    const period = cardGroupedPeriodContaining(GROUPED_SINCE_AUGUST, CALENDAR, PAYER, "2026-10-07");

    expect(period).not.toBeNull();
    const start = settledDayStart("2026-10-07");
    expect(period?.startsAt.getTime()).toBeLessThanOrEqual(start.getTime());
    expect(period?.closesAt.getTime()).toBeGreaterThan(start.getTime());
    expect(
      (period?.closesAt.getTime() ?? 0) - (period?.startsAt.getTime() ?? 0),
    ).toBeLessThanOrEqual(WEEK_MS);
    expect(CALENDAR.closesFor(PAYER, period?.closesAt ?? start)).toBe(true);
  });

  it("une semaine à cheval sur deux mois : le 30 septembre et le 1er octobre ont deux périodes", () => {
    const september = cardGroupedPeriodContaining(
      GROUPED_SINCE_AUGUST,
      CALENDAR,
      PAYER,
      "2026-09-30",
    );
    const october = cardGroupedPeriodContaining(
      GROUPED_SINCE_AUGUST,
      CALENDAR,
      PAYER,
      "2026-10-01",
    );

    expect(september?.closesAt).toEqual(paris("2026-10-01"));
    expect(october?.startsAt).toEqual(paris("2026-10-01"));
  });

  it("sans réglage, ou par commande : `null`, la facture seule", () => {
    expect(cardGroupedPeriodContaining([], CALENDAR, PAYER, "2026-10-07")).toBeNull();
    expect(
      cardGroupedPeriodContaining(
        [entry(paris("2026-08-01"), "per_order")],
        CALENDAR,
        PAYER,
        "2026-10-07",
      ),
    ).toBeNull();
  });

  it("le réglage se lit au DÉBUT de la période : un regroupement pris en cours de semaine n'y vaut pas", () => {
    const period = cardGroupedPeriodContaining(GROUPED_SINCE_AUGUST, CALENDAR, PAYER, "2026-10-07");
    const startsAt = period?.startsAt ?? paris("2026-10-07");
    const midWeek = [entry(new Date(startsAt.getTime() + 1), "per_period")];

    expect(cardGroupedPeriodContaining(midWeek, CALENDAR, PAYER, "2026-10-07")).toBeNull();
    expect(
      cardGroupedPeriodContaining([entry(startsAt, "per_period")], CALENDAR, PAYER, "2026-10-07"),
    ).toEqual(period);
  });
});

describe("cardGroupedPeriodClosingAt — l'émission d'une clôture", () => {
  it("rend la période du payeur qui se ferme là, celle que le verdict attend", () => {
    const awaited = cardGroupedPeriodContaining(
      GROUPED_SINCE_AUGUST,
      CALENDAR,
      PAYER,
      "2026-10-07",
    );
    const closesAt = awaited?.closesAt ?? paris("2026-10-07");

    expect(cardGroupedPeriodClosingAt(GROUPED_SINCE_AUGUST, CALENDAR, PAYER, closesAt)).toEqual(
      awaited,
    );
  });

  it("un instant qui n'est pas une clôture du payeur : `null`", () => {
    expect(
      cardGroupedPeriodClosingAt(
        GROUPED_SINCE_AUGUST,
        CALENDAR,
        PAYER,
        paris("2026-10-07", "12:00"),
      ),
    ).toBeNull();
  });

  it("un payeur mensuel par défaut clôt au 1er seulement", () => {
    const monthly = "c_month";
    expect(
      cardGroupedPeriodClosingAt(GROUPED_SINCE_AUGUST, CALENDAR, monthly, paris("2026-11-01")),
    ).toEqual({ startsAt: paris("2026-10-01"), closesAt: paris("2026-11-01") });
  });
});
