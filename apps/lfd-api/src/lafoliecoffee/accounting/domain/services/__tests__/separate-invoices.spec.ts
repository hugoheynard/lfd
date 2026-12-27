import { defaultModes, paris } from "./billing-mode-fixtures.js";
import { ENTITY_ID, frozenOrder } from "./collection-fixtures.js";
import { expectedInvoicePeriodOf } from "../expected-invoice-period.js";
import { withoutMovedSeparations } from "../invoice-group-under-lock.js";
import { InvoicingCalendar } from "../invoicing-calendar.js";
import {
  invoiceGroupKey,
  invoiceKeyOf,
  ordersByPayer,
  planMonthlyInvoices,
  type InvoiceableOrder,
  type MandateContext,
  type PayerInvoicePlan,
} from "../monthly-invoicing.js";
import type { PayerCommitmentSheet } from "../public-commitment-blocker.js";
import { invoicesLeavingAt, withNeutralSeparations } from "../separate-invoices.js";

/**
 * **La facture à part, sa partie pure** (plan
 * `plan-facturer-une-commande-a-part.md`, § 4.2). Les dates sont le SUJET et ne
 * se comparent qu'entre elles.
 */

const PLACED = new Date("2026-03-02T08:00:00.000Z");
const APRIL = paris("2026-04-01");
const MAY = paris("2026-05-01");

function bon(orderId: string, separateOrderId?: string): InvoiceableOrder {
  return {
    orderId,
    orderNumber: orderId.toUpperCase(),
    companyId: "c_port",
    placedAt: PLACED,
    receivedOn: "2026-03-10",
    billedCompanyId: null,
    frozen: frozenOrder(orderId, PLACED),
    deliveryNoteNumbers: [],
    budgetCommitment: null,
    ...(separateOrderId === undefined ? {} : { separateOrderId }),
    notPointed: false,
    adjustmentPendingSince: null,
  };
}

const CONTEXT: MandateContext = {
  legalEntityId: ENTITY_ID,
  follows: [],
  mandates: [],
  collectionForms: new Map(),
  collectionMeansOf: () => "sepa_debit",
};
const ON_QUOTE: ReadonlyMap<string, PayerCommitmentSheet> = new Map([
  [
    "c_port",
    { commitmentRequired: true, serviceCodeRequired: false, timing: "on_period_quote" as const },
  ],
]);

function plan(orders: readonly InvoiceableOrder[], already: ReadonlySet<string> = new Set()) {
  return planMonthlyInvoices(ordersByPayer(orders, []), CONTEXT, already).invoices;
}

const idsOf = (groups: readonly PayerInvoicePlan[]) =>
  groups.map((group) => group.billable.map((order) => order.orderId));

describe("la clé d'une facture", () => {
  it("sans commande à part, identique au caractère près", () => {
    expect(invoiceGroupKey("c", "m", null)).toBe("c|m");
    expect(invoiceGroupKey("c", null, { number: "13", serviceCode: "RH" })).toBe('c||["13","RH"]');
  });

  it("à part, distincte de l'habituelle et de tout engagement", () => {
    const keys = [
      invoiceGroupKey("c", "m", null),
      invoiceGroupKey("c", "m", null, "o1"),
      invoiceGroupKey("c", "m", null, "o2"),
      invoiceGroupKey("c", "m", { number: "o1", serviceCode: "" }),
      invoiceGroupKey("c", "m", { number: "o1", serviceCode: "" }, "o1"),
    ];
    expect(new Set(keys).size).toBe(keys.length);
  });
});

describe("planMonthlyInvoices — les commandes à part", () => {
  it("une marquée et deux ordinaires : deux factures ; son complément va avec elle", () => {
    const groups = plan([bon("o1"), bon("o2", "o2"), bon("o3"), bon("s2", "o2")]);

    expect(idsOf(groups)).toEqual([
      ["o1", "o3"],
      ["o2", "s2"],
    ]);
    expect(groups.map((group) => group.separateOrderId)).toEqual([undefined, "o2"]);
  });

  it("deux marquées ne se regroupent pas, et une facture déjà émise n'en bloque pas une autre", () => {
    const [first] = plan([bon("o1", "o1")]);
    const already = new Set(first === undefined ? [] : [invoiceKeyOf(first)]);

    expect(idsOf(plan([bon("o1", "o1"), bon("o2", "o2"), bon("o3")], already))).toEqual([
      ["o2"],
      ["o3"],
    ]);
  });

  it("un payeur sur devis de période garde une seule facture", () => {
    const payers = withNeutralSeparations(
      ordersByPayer([bon("o1"), bon("o2", "o2")], []),
      ON_QUOTE,
    );

    expect(idsOf(planMonthlyInvoices(payers, CONTEXT, new Set()).invoices)).toEqual([["o1", "o2"]]);
  });
});

describe("invoicesLeavingAt — la clôture rejouée", () => {
  const groups = plan([bon("o1"), bon("o2", "o2")]);
  const standing = { closesAt: APRIL, blockedSeparateOrders: new Set<string>() };

  it("premier passage : tout part, même après une clôture plus ancienne", () => {
    expect(invoicesLeavingAt(groups, { ...standing, lastRunClosure: null })).toEqual(groups);
    expect(invoicesLeavingAt(groups, { ...standing, lastRunClosure: paris("2026-03-01") })).toEqual(
      groups,
    );
  });

  it("clôture déjà passée : la marquée attend, sauf si son refus y est rangé", () => {
    const passed = { ...standing, lastRunClosure: APRIL };

    expect(idsOf(invoicesLeavingAt(groups, passed))).toEqual([["o1"]]);
    expect(
      invoicesLeavingAt(groups, { ...passed, blockedSeparateOrders: new Set(["o2"]) }),
    ).toEqual(groups);
  });

  it("la prévision annonce la clôture que l'émission retient", () => {
    const calendar = InvoicingCalendar.of(defaultModes(), []);
    const at = (lastRunClosure: Date | null) =>
      expectedInvoicePeriodOf("2026-03-10", "c_port", calendar, {
        floorDay: "2026-02-01",
        lastRunClosure,
      })?.closesAt;

    expect(at(null)).toEqual(APRIL);
    expect(at(APRIL)).toEqual(MAY);
    expect(
      expectedInvoicePeriodOf("2026-01-10", "c_port", calendar, {
        floorDay: "2026-02-01",
        lastRunClosure: null,
      }),
    ).toBeNull();
  });
});

describe("withoutMovedSeparations — sous le verrou", () => {
  const [usual] = plan([bon("o1"), bon("o2")]);
  const [apart] = plan([bon("o3", "o3")]);

  it("un bon mis à part, ou rendu, sort du groupe préparé", () => {
    if (usual === undefined || apart === undefined) {
      throw new TypeError("deux groupes préparés");
    }
    const kept = withoutMovedSeparations(usual, [bon("o1"), bon("o2", "o2")], false);

    expect(kept?.billable.map((order) => order.orderId)).toEqual(["o1"]);
    expect(withoutMovedSeparations(apart, [bon("o3")], false)).toBeNull();
  });

  it("neutralisée, la marque ne fait sortir personne", () => {
    if (usual === undefined) {
      throw new TypeError("un groupe préparé");
    }
    expect(withoutMovedSeparations(usual, [bon("o1"), bon("o2", "o2")], true)).toEqual(usual);
  });
});
