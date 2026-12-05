import {
  defaultModes,
  paris,
} from "../../../../domain/services/__tests__/billing-mode-fixtures.js";
import type { BillingFollow } from "../../../../domain/ports/statement-billing.reader.js";
import { InvoicingCalendar } from "../../../../domain/services/invoicing-calendar.js";
import type { OfferedOrder } from "../../ports/offered-orders.reader.js";
import { offeredOrdersAt } from "../offered-at-closure.js";

/**
 * Les offertes d'une clôture, pures. Les jours et les clôtures sont le SUJET :
 * ils ne se comparent qu'entre eux, jamais à l'horloge.
 */
const APRIL = paris("2026-04-01");
const MAY = paris("2026-05-01");
const PLACED = new Date("2026-03-02T08:00:00.000Z");
const CALENDAR = InvoicingCalendar.of(defaultModes(), []);

function offered(orderId: string, companyId: string, receivedOn: string): OfferedOrder {
  return {
    orderId,
    orderNumber: `CMD-${orderId}`,
    companyId,
    billedCompanyId: null,
    placedAt: PLACED,
    receivedOn,
    offeredValueCents: 1800,
  };
}

describe("offeredOrdersAt", () => {
  it("range une offerte sous la clôture dont la période contient son jour de remise", () => {
    const orders = [
      offered("o_mar", "c_port", "2026-03-20"),
      offered("o_apr", "c_port", "2026-04-02"),
    ];

    expect(offeredOrdersAt(orders, [], CALENDAR, APRIL).map((r) => r.order.orderId)).toEqual([
      "o_mar",
    ]);
    expect(offeredOrdersAt(orders, [], CALENDAR, MAY).map((r) => r.order.orderId)).toEqual([
      "o_apr",
    ]);
  });

  it("ne reprend pas une offerte d'une période passée : rien n'est à rattraper", () => {
    const late = offered("o_feb", "c_port", "2026-02-15");

    expect(offeredOrdersAt([late], [], CALENDAR, APRIL)).toEqual([]);
  });

  it("range l'offerte d'un site sous son principal, qui la paierait", () => {
    const follows: BillingFollow[] = [
      {
        companyId: "c_site",
        payerId: "c_main",
        payerName: "Maison Mère",
        validFrom: new Date("2026-01-01T00:00:00.000Z"),
        validTo: null,
      },
    ];

    const [row] = offeredOrdersAt(
      [offered("o_site", "c_site", "2026-03-10")],
      follows,
      CALENDAR,
      APRIL,
    );

    expect(row).toMatchObject({ payerId: "c_main", order: { companyId: "c_site" } });
  });

  it("garde le payeur figé à la passation", () => {
    const [row] = offeredOrdersAt(
      [{ ...offered("o_fixed", "c_site", "2026-03-10"), billedCompanyId: "c_other" }],
      [],
      CALENDAR,
      APRIL,
    );

    expect(row?.payerId).toBe("c_other");
  });
});
