import {
  InvoiceSeparationAlreadyEngagedError,
  InvoiceSeparationFollowsOriginError,
  InvoiceSeparationInPeriodQuoteError,
  InvoiceSeparationNotConcernedError,
  InvoiceSeparationPayerOnQuoteError,
} from "../../errors/invoice-separation-errors.js";
import type { AccountEngagement } from "../../ports/account-order-engagement.js";
import { PRIVATE_PAYER, type PayerCommitmentTerms } from "../../services/budget-commitment-rule.js";
import {
  OrderInvoiceSeparation,
  type AccountingStanding,
  type OrderInvoiceSeparationSnapshot,
  type SeparationFacts,
  type SeparationRelative,
} from "../order-invoice-separation.js";

/**
 * **La facture à part d'une commande** (plan
 * `plan-facturer-une-commande-a-part.md`, § 3) : la commande, ses compléments
 * et ses reliquats transformés bougent selon ce que la comptabilité en a pris.
 */

const FREE: AccountingStanding = { engagement: { kind: "free" }, quote: null };
const INVOICED: AccountingStanding = {
  engagement: { kind: "invoiced", invoiceNumber: "FA-LFD-000012", issuedOn: "2026-10-31" },
  quote: null,
};
const QUOTED: AccountingStanding = {
  engagement: { kind: "free" },
  quote: { quoteId: "pq_1", quoteNumber: "D-20261031-1" },
};
const ON_QUOTE: PayerCommitmentTerms = {
  kind: "public",
  commitmentRequired: true,
  serviceCodeRequired: false,
  defaultServiceCode: "",
  timing: "on_period_quote",
};

function relative(orderId: string, overrides: Partial<SeparationRelative> = {}) {
  return {
    orderId,
    orderNumber: orderId.toUpperCase(),
    leaderId: orderId,
    separateOrderId: null,
    ...overrides,
  };
}

function separation(overrides: Partial<OrderInvoiceSeparationSnapshot> = {}) {
  return OrderInvoiceSeparation.fromSnapshot({
    orderId: "o_1",
    orderNumber: "ORD-1",
    placedByUserId: "usr_1",
    payerCompanyId: "co_1",
    cancelled: false,
    onAccount: true,
    supplementOf: null,
    separateOrder: null,
    relatives: [],
    ...overrides,
  });
}

function facts(
  standings: Readonly<Record<string, AccountingStanding>> = {},
  overrides: Partial<SeparationFacts> = {},
): SeparationFacts {
  const all = ["o_1", "s_1", "b_1", "bs_1"].map((id) => [id, standings[id] ?? FREE] as const);
  return { payerInHouse: false, payerTerms: PRIVATE_PAYER, standings: new Map(all), ...overrides };
}

const OWN = { orderId: "o_1", orderNumber: "ORD-1" };
const FAMILY = [
  relative("s_1", { leaderId: "o_1" }),
  relative("b_1"),
  relative("bs_1", { leaderId: "b_1" }),
];

describe("OrderInvoiceSeparation — mettre à part et rendre", () => {
  it("mise à part, elle porte son propre identifiant, et sa famille avec elle", () => {
    const order = separation({ relatives: FAMILY });

    expect(order.separate(facts())).toBe(true);
    expect([...order.pendingMarks]).toEqual([
      ["o_1", "o_1"],
      ["s_1", "o_1"],
      ["b_1", "o_1"],
      ["bs_1", "o_1"],
    ]);
  });

  it("rendue à la facture habituelle, toute la famille l'est", () => {
    const order = separation({
      separateOrder: OWN,
      relatives: FAMILY.map((member) => ({ ...member, separateOrderId: "o_1" })),
    });

    expect(order.regroup(facts())).toBe(true);
    expect(new Set(order.pendingMarks.values())).toEqual(new Set([null]));
    expect(order.pendingMarks.size).toBe(4);
  });

  it("le même choix n'est pas un geste", () => {
    const apart = separation({ separateOrder: OWN });
    const usual = separation();

    expect(apart.separate(facts())).toBe(false);
    expect(usual.regroup(facts())).toBe(false);
    expect(apart.pendingMarks.size + usual.pendingMarks.size).toBe(0);
  });

  it("un reliquat déjà facturé à une autre clôture garde sa facture, sans retenir le geste", () => {
    const order = separation({ relatives: FAMILY });

    expect(order.separate(facts({ b_1: INVOICED }))).toBe(true);
    expect([...order.pendingMarks.keys()]).toEqual(["o_1", "s_1"]);
  });

  it("un reliquat dont le complément est pris reste entier avec lui", () => {
    const order = separation({ relatives: FAMILY });

    order.separate(facts({ bs_1: QUOTED }));

    expect([...order.pendingMarks.keys()]).toEqual(["o_1", "s_1"]);
  });

  it("un reliquat mis à part pour lui-même garde sa facture : deux marquées ne se regroupent pas", () => {
    const order = separation({ relatives: [relative("b_1", { separateOrderId: "b_1" })] });

    order.separate(facts());

    expect([...order.pendingMarks.keys()]).toEqual(["o_1"]);
  });

  it("un reliquat né à part se rend seul à la facture habituelle", () => {
    const backorder = separation({ separateOrder: { orderId: "o_0", orderNumber: "ORD-0" } });

    expect(backorder.regroup(facts())).toBe(true);
    expect([...backorder.pendingMarks]).toEqual([["o_1", null]]);
  });
});

describe("OrderInvoiceSeparation — les refus", () => {
  const separate = (order: OrderInvoiceSeparation, given: SeparationFacts) => () =>
    order.separate(given);

  it("sans facture de période : annulée, pas au compte, payeur maison", () => {
    expect(separate(separation({ cancelled: true }), facts())).toThrow(/elle est annulée/u);
    expect(separate(separation({ onAccount: false }), facts())).toThrow(/pas au compte/u);
    expect(separate(separation(), facts({}, { payerInHouse: true }))).toThrow(
      InvoiceSeparationNotConcernedError,
    );
  });

  it("un complément renvoie à son origine, nommée", () => {
    const supplement = separation({ supplementOf: { orderId: "o_0", orderNumber: "ORD-0" } });

    expect(separate(supplement, facts())).toThrow(InvoiceSeparationFollowsOriginError);
    expect(separate(supplement, facts())).toThrow(/faites ce choix sur la commande ORD-0/u);
  });

  it("facturée : le numéro et l'avoir pour sortie", () => {
    const given = facts({ o_1: INVOICED });

    expect(separate(separation(), given)).toThrow(/ORD-1 est déjà facturée \(FA-LFD-000012\)/u);
    expect(separate(separation(), given)).toThrow(/l'avoir/u);
  });

  it("un complément déjà pris refuse le geste, en nommant les deux commandes", () => {
    const order = separation({ relatives: FAMILY });

    expect(separate(order, facts({ s_1: INVOICED }))).toThrow(InvoiceSeparationAlreadyEngagedError);
    expect(separate(order, facts({ s_1: INVOICED }))).toThrow(
      /S_1 .*facture de la commande ORD-1/u,
    );
    expect(order.pendingMarks.size).toBe(0);
  });

  it.each<[AccountEngagement | null, RegExp]>([
    [
      { kind: "collecting", state: "batched", collectionDay: null, statementNumber: null },
      /prélèvement en cours/u,
    ],
    [{ kind: "collected", state: "collected", collectionDay: null }, /déjà prélevée/u],
    [{ kind: "settled_otherwise" }, /réglée autrement/u],
    [{ kind: "written_off" }, /passée en perte/u],
    [{ kind: "returned_before" }, /rejetée par la banque/u],
    [null, /engagée en comptabilité/u],
  ])("prise par la comptabilité (%j) : le refus dit le cas réel", (engagement, words) => {
    expect(separate(separation(), facts({ o_1: { engagement, quote: null } }))).toThrow(words);
  });

  it("dans un devis de période : renvoyée au devis", () => {
    expect(separate(separation(), facts({ o_1: QUOTED }))).toThrow(
      InvoiceSeparationInPeriodQuoteError,
    );
  });

  it("payeur sur devis de période : mettre à part est refusé, rendre reste permis", () => {
    const given = facts({}, { payerTerms: ON_QUOTE });

    expect(separate(separation(), given)).toThrow(InvoiceSeparationPayerOnQuoteError);
    expect(separation({ separateOrder: OWN }).regroup(given)).toBe(true);
  });

  it("l'écran lit le refus même du geste, ou rien", () => {
    const given = facts({}, { payerTerms: ON_QUOTE });

    expect(separation().refusalToChange(given)).toBeInstanceOf(InvoiceSeparationPayerOnQuoteError);
    expect(separation({ separateOrder: OWN }).refusalToChange(given)).toBeNull();
    expect(separation().refusalToChange(facts())).toBeNull();
  });
});
