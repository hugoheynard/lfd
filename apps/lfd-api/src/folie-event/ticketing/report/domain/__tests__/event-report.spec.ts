import { eventReportOf } from "../event-report.js";
import type { EventReportFigures } from "../ports/event-report.reader.js";

const NONE = { issued: 0, standing: 0, used: 0, cancelled: 0, valueCents: 0 };

const FIGURES: EventReportFigures = {
  sold: { issued: 3, standing: 2, used: 1, cancelled: 1, valueCents: 3000 },
  offered: { issued: 1, standing: 1, used: 0, cancelled: 0, valueCents: 1500 },
  free: NONE,
  reissued: 2,
  refundedTickets: 1,
  resales: { count: 0, soldCents: 0, dueCents: 0 },
  presence: { ticketEntries: 4, walkIns: 2, exits: 1 },
  rates: [
    { vatRatePercent: 5.5, collectedCents: 4500, refundDecidedCents: 1500 },
    { vatRatePercent: null, collectedCents: 0, refundDecidedCents: 0 },
  ],
  money: {
    paidPurchases: 3,
    collectedCents: 6000,
    unticketedCents: 1500,
    refundDecidedCents: 3000,
    refundedCents: 1000,
    toRefundCents: 2000,
    refundedByHandPurchases: 1,
    refundedByHandCollectedCents: 1500,
  },
};

describe("eventReportOf — le bilan d'un événement", () => {
  it("par taux, le net déduit le remboursement décidé ; au total, ce que payment a rendu", () => {
    const { revenue } = eventReportOf(FIGURES);

    expect(revenue.byRate).toEqual([
      { vatRatePercent: 5.5, collectedCents: 4500, refundDecidedCents: 1500, netCents: 3000 },
      { vatRatePercent: null, collectedCents: 0, refundDecidedCents: 0, netCents: 0 },
    ]);
    expect(revenue).toMatchObject({
      collectedCents: 6000,
      refundedCents: 1000,
      toRefundCents: 2000,
      netCents: 5000,
      refundedByHand: { purchases: 1, collectedCents: 1500 },
    });
  });

  it("les présents sont les billets entrés et les entrées sans billet ; les sorties ne les retirent pas", () => {
    expect(eventReportOf(FIGURES).presence).toEqual({
      ticketEntries: 4,
      walkIns: 2,
      exits: 1,
      attended: 6,
    });
  });

  it("les billets gardent leurs comptes par origine, réémis et rendus à part", () => {
    expect(eventReportOf(FIGURES).tickets).toEqual({
      sold: FIGURES.sold,
      offered: FIGURES.offered,
      free: NONE,
      reissued: 2,
      refunded: 1,
      resold: { count: 0, soldCents: 0, dueCents: 0 },
    });
  });
});
