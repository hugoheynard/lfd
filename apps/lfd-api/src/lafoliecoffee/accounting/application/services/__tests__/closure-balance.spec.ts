import type { ClosureInvoiceRowView } from "@lfd/backoffice-contracts";

import type { InvoiceDebitFact } from "../../../domain/services/invoice-settlement.js";
import {
  closureBalance,
  placeOf,
  type BalancedInvoice,
  type CollectionVerdicts,
} from "../closure-balance.js";

/** Les jours sont le SUJET : ils ne se comparent qu'entre eux. */
const TODAY = "2026-04-20";

function invoice(overrides: Partial<BalancedInvoice> = {}): BalancedInvoice {
  return {
    invoiceId: "inv_1",
    payerCompanyId: "c_1",
    name: "Chalet Arolle",
    totalCents: 10_000,
    dueOn: "2026-04-30",
    means: "sepa_debit",
    facts: undefined,
    orderStates: ["due"],
    cardSettled: false,
    ...overrides,
  };
}

function verdicts(overrides: Partial<CollectionVerdicts> = {}): CollectionVerdicts {
  return {
    collectable: new Set(),
    excluded: new Map(),
    currentMeansOf: () => "sepa_debit",
    ...overrides,
  };
}

function debit(overrides: Partial<InvoiceDebitFact> = {}): InvoiceDebitFact {
  return {
    batchId: "b1",
    batchStatus: "deposited",
    constitutedAt: new Date("2026-04-01T08:00:00.000Z"),
    requestedCollectionDay: "2026-04-15",
    noticeCollectionDay: null,
    returnResolution: null,
    returnedOn: null,
    invoiceCountOnDebit: 1,
    ...overrides,
  };
}

const debited = (...debits: InvoiceDebitFact[]) => ({
  facts: { debits, blocked: true, transferReceivedOn: null },
});

const nameOf = (
  overrides: Partial<BalancedInvoice>,
  judged: CollectionVerdicts | null = verdicts(),
): string => placeOf(invoice(overrides), judged, TODAY).name;

describe("placeOf — la case d'une facture émise", () => {
  it.each<[string, Partial<BalancedInvoice>, string]>([
    ["déposée à la banque", { ...debited(debit()), orderStates: ["collected"] }, "in_collection"],
    [
      "dans un lot préparé",
      { ...debited(debit({ batchStatus: "constituted" })), orderStates: ["batched"] },
      "in_collection",
    ],
    [
      "rejetée, pas encore traitée",
      { ...debited(debit({ returnResolution: "pending" })), orderStates: ["returned"] },
      "rejected",
    ],
    [
      "passée en perte",
      { ...debited(debit({ returnResolution: "written_off" })), orderStates: ["written_off"] },
      "written_off",
    ],
    ["réglée autrement", { orderStates: ["settled_otherwise"] }, "settled"],
    ["annulée", { orderStates: ["cancelled"] }, "cancelled"],
    ["rien à payer", { means: "nothing_due", orderStates: [] }, "nothing_due"],
    ["virement attendu", { means: "bank_transfer" }, "transfer_expected"],
    ["virement en retard", { means: "bank_transfer", dueOn: "2026-04-01" }, "transfer_overdue"],
    [
      "virement reçu",
      {
        means: "bank_transfer",
        facts: { debits: [], blocked: true, transferReceivedOn: "2026-04-10" },
      },
      "transfer_received",
    ],
  ])("%s", (_, overrides, expected) => {
    expect(nameOf(overrides)).toBe(expected);
  });

  it("pas encore dans un lot : le verdict du fichier aujourd'hui", () => {
    expect(nameOf({}, verdicts({ collectable: new Set(["inv_1"]) }))).toBe("in_collection");
    expect(
      placeOf(invoice(), verdicts({ excluded: new Map([["inv_1", "no_mandate"]]) }), TODAY),
    ).toEqual({ name: "not_collectable", reason: "no_mandate" });
  });

  it("écartée d'un lot puis annulé : le lot mort ne la dit pas prélevée", () => {
    const dead = { ...debited(debit({ batchStatus: "cancelled" })), orderStates: ["due" as const] };
    expect(nameOf(dead, verdicts({ excluded: new Map([["inv_1", "no_mandate"]]) }))).toBe(
      "not_collectable",
    );
  });

  it("un payeur passé au virement, sans mandat : elle se règle par virement", () => {
    expect(nameOf({}, verdicts({ currentMeansOf: () => "bank_transfer" }))).toBe(
      "transfer_expected",
    );
  });

  it("un bon sur deux réglé autrement, ou un mandat ailleurs : à vérifier", () => {
    expect(nameOf({ orderStates: ["due", "settled_otherwise"] })).toBe("to_check");
    expect(nameOf({ orderStates: ["due"] })).toBe("to_check");
  });

  it("un rejet re-présenté se juge de nouveau", () => {
    const again = { ...debited(debit({ returnResolution: "represented" })) };
    expect(nameOf(again, verdicts({ collectable: new Set(["inv_1"]) }))).toBe("in_collection");
  });

  it("prélèvement pas encore en service : la facture entrera au premier fichier", () => {
    expect(nameOf({}, null)).toBe("in_collection");
  });
});

describe("closureBalance — la somme des cases", () => {
  function row(overrides: Partial<ClosureInvoiceRowView>): ClosureInvoiceRowView {
    return {
      key: "upcoming:c_2",
      payerCompanyId: "c_2",
      tradeName: "",
      legalName: "Le Refuge SAS",
      day: null,
      dayKind: "planned",
      orderCount: 1,
      htCents: 0,
      vatCents: 0,
      ttcCents: 5_000,
      status: "to_issue",
      payment: { means: "sepa_debit", mandateReference: null },
      number: null,
      orderBlockers: [],
      payerBlockers: [],
      notice: null,
      retainedMessage: null,
      ...overrides,
    };
  }

  it("compte l'émis et l'à venir, et laisse dehors les retenues et les devis", () => {
    const view = closureBalance(
      [invoice()],
      [row({}), row({ status: "retained", ttcCents: 700 }), row({ status: "quote_shelved" })],
      verdicts({ collectable: new Set(["inv_1"]) }),
      TODAY,
    );

    expect(view).toMatchObject({
      totalCents: 15_000,
      invoiceCount: 2,
      forecastCents: 5_000,
      missingCents: 5_000,
      retainedCents: 700,
      quotedCents: 5_000,
    });
    expect(view.cases.map((entry) => [entry.name, entry.reason, entry.amountCents])).toEqual([
      ["in_collection", null, 10_000],
      ["not_collectable", "no_mandate", 5_000],
    ]);
  });
});
