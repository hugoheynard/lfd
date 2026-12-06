import type {
  PointageClosureGroupView,
  PointageClosuresView,
  PointageClosureView,
  PointageOfferedOrderView,
  PointageOrderView,
} from "@lfd/backoffice-contracts";

import { nextMonthStart, windowForReceipts } from "../pointage-day-window.js";
import { closuresOfDay, daysOfMonth } from "../pointage-days.view.js";

// Les dates ne sont comparées qu'entre elles : aucune n'est lue contre l'horloge.
function order(
  orderId: string,
  receivedOn: string | null,
  pointed: boolean,
  gaps: PointageOrderView["gaps"] = [],
): PointageOrderView {
  return {
    orderId,
    orderNumber: `CMD-${orderId}`,
    companyId: "payer",
    receivedOn,
    settledOn: receivedOn,
    totalCents: 1000,
    gaps,
    heldForPointage: !pointed,
    pointage: pointed ? { pointedAt: "x", pointedByStaffId: "s", note: "" } : null,
    draftGestures: [],
  };
}

function group(
  orders: readonly PointageOrderView[],
  verdict: PointageClosureGroupView["verdict"] = "will_leave",
  payerCompanyId = "payer",
): PointageClosureGroupView {
  return {
    payerCompanyId,
    payerName: `Raison ${payerCompanyId}`,
    payerTradeName: null,
    orders,
    mandateReference: null,
    budgetCommitmentNumber: null,
    periodStartsAt: "2026-11-01T00:00:00.000Z",
    orderCount: orders.length,
    toPointCount: orders.filter((o) => o.heldForPointage).length,
    verdict,
    orderBlockers: [],
    payerBlockers: [],
    periodQuote: false,
    retainedUntil: null,
    resumedOn: null,
    retainedMessage: null,
  };
}

function closure(groups: readonly PointageClosureGroupView[]): PointageClosureView {
  return {
    closesAt: "2026-12-01T00:00:00.000Z",
    issuesAt: "2026-11-30T22:55:00.000Z",
    passed: false,
    modes: ["monthly"],
    orderCount: 0,
    toPointCount: 0,
    retainedCount: 0,
    groups,
  };
}

function view(closures: readonly PointageClosureView[]): PointageClosuresView {
  return { entityId: "e", hold: { holds: true, enabledFrom: null }, closures, truncated: false };
}

describe("closuresOfDay", () => {
  it("ne garde que les bons reçus ce jour, et recompte la facture et la clôture", () => {
    const [only] = closuresOfDay(
      [
        closure([
          group(
            [
              order("a", "2026-11-03", true),
              order("b", "2026-11-03", false),
              order("c", "2026-11-04", false),
            ],
            "retained",
          ),
        ]),
      ],
      "2026-11-03",
    );
    expect(only?.groups[0]?.orders?.map((o) => o.orderId)).toEqual(["a", "b"]);
    expect(only).toMatchObject({ orderCount: 2, toPointCount: 1, retainedCount: 1 });
    expect(only?.groups[0]).toMatchObject({ orderCount: 2, toPointCount: 1, verdict: "retained" });
  });

  it("retire la facture et la clôture qui n'ont aucun bon ce jour", () => {
    expect(
      closuresOfDay([closure([group([order("c", "2026-11-04", false)])])], "2026-11-03"),
    ).toEqual([]);
  });

  it("n'attribue à aucun jour un bon sans date de réception", () => {
    expect(
      closuresOfDay(
        [closure([group([order("n", null, false, ["delivery_unknown"])])])],
        "2026-11-03",
      ),
    ).toEqual([]);
  });
});

function offered(orderId: string, receivedOn: string): PointageOfferedOrderView {
  return {
    ...order(orderId, receivedOn, false),
    settledOn: null,
    totalCents: 0,
    heldForPointage: false,
    payerCompanyId: "payer",
    payerName: "Raison payer",
    payerTradeName: null,
    offeredValueCents: 2400,
  };
}

describe("closuresOfDay — les offertes (§ 2.6 du plan des offertes)", () => {
  it("garde une clôture qui n'a qu'une offerte ce jour, sans rien compter", () => {
    const [only] = closuresOfDay(
      [{ ...closure([]), offered: [offered("o1", "2026-11-03"), offered("o2", "2026-11-04")] }],
      "2026-11-03",
    );
    expect(only?.offered?.map((o) => o.orderId)).toEqual(["o1"]);
    expect(only).toMatchObject({ orderCount: 0, toPointCount: 0, retainedCount: 0, groups: [] });
  });

  it("n'écrit pas le champ quand aucune offerte n'est de ce jour", () => {
    const [only] = closuresOfDay(
      [
        {
          ...closure([group([order("a", "2026-11-03", false)])]),
          offered: [offered("o2", "2026-11-04")],
        },
      ],
      "2026-11-03",
    );
    expect(only).not.toHaveProperty("offered");
  });

  it("ne compte pas une offerte dans les jours du mois : elle ne se pointe pas", () => {
    const days = daysOfMonth(
      view([{ ...closure([]), offered: [offered("o1", "2026-11-03")] }]),
      "2026-11",
    );
    expect(days).toEqual([]);
  });
});

describe("daysOfMonth", () => {
  it("dit « pointé » un jour dont tous les bons le sont, « à pointer » sinon, dans l'ordre", () => {
    const days = daysOfMonth(
      view([
        closure([
          group([
            order("b", "2026-11-05", true),
            order("c", "2026-11-05", false),
            order("a", "2026-11-02", true),
          ]),
        ]),
      ]),
      "2026-11",
    );
    expect(days).toMatchObject([
      { day: "2026-11-02", orderCount: 1, pointedCount: 1, status: "pointed" },
      { day: "2026-11-05", orderCount: 2, pointedCount: 1, status: "to_point" },
    ]);
  });

  it("compte aussi payeur par payeur, pour que l'écran recolore sur une recherche", () => {
    const [day] = daysOfMonth(
      view([
        closure([
          group([order("a", "2026-11-02", true)], "will_leave", "cafe"),
          group([order("b", "2026-11-02", false)], "will_leave", "hotel"),
        ]),
      ]),
      "2026-11",
    );
    expect(day?.status).toBe("to_point");
    expect(day?.payers).toEqual([
      {
        payerCompanyId: "cafe",
        payerName: "Raison cafe",
        payerTradeName: null,
        orderCount: 1,
        pointedCount: 1,
      },
      {
        payerCompanyId: "hotel",
        payerName: "Raison hotel",
        payerTradeName: null,
        orderCount: 1,
        pointedCount: 0,
      },
    ]);
  });

  it("compte « à pointer » un bon qui porte un écart", () => {
    const [day] = daysOfMonth(
      view([closure([group([order("a", "2026-11-02", false, ["open_stop"])])])]),
      "2026-11",
    );
    expect(day?.status).toBe("to_point");
  });

  it("ignore les bons des autres mois et ceux sans date, et ne compte qu'une fois un bon lu deux fois", () => {
    const twice = order("a", "2026-11-02", true);
    const days = daysOfMonth(
      view([
        closure([group([twice, order("x", "2026-12-01", false), order("n", null, false)])]),
        closure([group([twice])]),
      ]),
      "2026-11",
    );
    expect(days).toMatchObject([
      { day: "2026-11-02", orderCount: 1, pointedCount: 1, status: "pointed" },
    ]);
    expect(days[0]?.payers).toHaveLength(1);
  });
});

describe("la fenêtre d'une lecture par jour", () => {
  it("passe au mois suivant, et à l'année suivante en décembre", () => {
    expect(nextMonthStart("2026-11")).toBe("2026-12-01");
    expect(nextMonthStart("2026-12")).toBe("2027-01-01");
  });

  it("prolonge la fenêtre de l'horizon d'une clôture mensuelle", () => {
    expect(windowForReceipts("2026-11-01", "2026-12-01")).toEqual({
      from: "2026-11-01",
      to: "2027-01-06",
    });
  });
});
