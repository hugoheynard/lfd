import { SELLER_FACTS } from "../../../../../invoicing/channels/__tests__/invoicing-fixtures.js";
import { CardGroupedInvoiceBlockedEvent } from "../../../domain/events/card-invoicing.events.js";
import { RefundNotCreditedEvent } from "../../../domain/events/refund-not-credited.event.js";
import type { CardInvoiceCandidate } from "../../../domain/services/card-invoicing.js";
import type { FrozenInvoiceOrder } from "../../../domain/services/invoice-dossier.types.js";
import { paris } from "../../../domain/services/__tests__/billing-mode-fixtures.js";
import { frozenOrder } from "../../../domain/services/__tests__/collection-fixtures.js";
import { groupedWorld } from "../../commands/__tests__/card-grouped-world.js";
import { linkedOrderIds } from "./invoice-issuer-doubles.js";

/**
 * **La facture regroupée d'un payeur à une clôture**
 * (`plan-facture-carte-regroupee.md`, § 3.4, § 8.1 à § 8.4, § 8.8) —
 * l'orchestration, ports doublés. Les instants sont le SUJET : ils ne se
 * comparent qu'entre eux et à l'horloge FIXE du monde.
 */

const ENTITY = { id: SELLER_FACTS.legalEntityId, name: "La Folie Douce" };
const PERIOD = { startsAt: paris("2026-09-01"), closesAt: paris("2026-10-01") };
/** La veille de la clôture, 23h57 à Paris. */
const AT = paris("2026-09-30", "23:57");
const ISSUED_ON = "2026-09-30";

function order(id: string, overrides: Partial<CardInvoiceCandidate> = {}): CardInvoiceCandidate {
  const paidAt = paris(`2026-09-1${id.slice(-1)}`, "09:00");
  return {
    orderId: id,
    orderNumber: `ORD-${id}`,
    companyId: "c_port",
    billedCompanyId: null,
    placedAt: paidAt,
    clientele: "pro",
    cancelled: false,
    paymentStatus: "paid",
    totalCents: 1_000,
    billableCents: 1_000,
    paidAt,
    handedOverAt: paidAt,
    receivedOn: `2026-09-1${id.slice(-1)}`,
    settledOn: `2026-09-1${id.slice(-1)}`,
    invoiced: false,
    chargedCents: 1_000,
    refundedCents: 0,
    adjustmentRefundedCents: 0,
    adjustmentPending: false,
    adjustmentStopped: false,
    follows: [],
    frozen: frozenOrder(`ORD-${id}`, paidAt),
    deliveryNoteNumbers: [`BL-${id}-1`],
    ...overrides,
  };
}

/** Un bon de 10 c HT à 5,5 % : sa TVA s'arrondit à 1 c — trois ne font pas 3 c sur le total. */
function tinyFrozen(reference: string, createdAt: Date): FrozenInvoiceOrder {
  const base = frozenOrder(reference, createdAt);
  return {
    ...base,
    lines: base.lines.map((line) => ({ ...line, unitPriceMillicents: 10_000, lineTotalCents: 10 })),
    vatShares: [{ rate: 5.5, amountCents: 1 }],
    vatCents: 1,
    totalCents: 11,
  };
}

function seed(
  w: ReturnType<typeof groupedWorld>,
  candidates: readonly CardInvoiceCandidate[],
): void {
  for (const candidate of candidates) {
    w.reader.orders.set(candidate.orderId, candidate);
  }
  w.orders.byPayer.set(
    "c_port",
    candidates.map((candidate) => candidate.orderId),
  );
}

const run = (w: ReturnType<typeof groupedWorld>) =>
  w.payer.issue({
    legalEntity: ENTITY,
    payerCompanyId: "c_port",
    period: PERIOD,
    issuedOn: ISSUED_ON,
    at: AT,
  });

describe("CardGroupedPayerInvoicing — une facture pour les commandes de la période", () => {
  it("trois commandes : UNE facture acquittée, total juste, une référence par commande, sous leurs verrous", async () => {
    const w = groupedWorld(AT);
    seed(w, [order("o_3"), order("o_1"), order("o_2")]);

    expect(await run(w)).toMatchObject({ kind: "issued", payerCompanyId: "c_port" });

    expect(w.lock.locked).toEqual(["o_1", "o_2", "o_3"]);
    expect(w.invoices.inserted).toHaveLength(1);
    const invoice = w.invoices.inserted[0];
    const state = invoice?.toState();
    expect(state?.vat.totalCents).toBe(3_000);
    expect(state?.prepayment).toEqual({
      amountCents: 3_000,
      paidOn: "2026-09-13",
      roundingCents: 0,
    });
    expect(state?.paymentMeans?.code).toBe("48");
    expect(state?.issuedOn).toBe(ISSUED_ON);
    expect(state?.dueOn).toBe(ISSUED_ON);
    expect(invoice?.isAcquitted).toBe(true);
    expect(state?.orders.map((reference) => reference.reference)).toEqual([
      "ORD-o_1",
      "ORD-o_2",
      "ORD-o_3",
    ]);
    expect(state?.orders[0]).toMatchObject({
      receivedOn: "2026-09-11",
      deliveryNoteNumbers: ["BL-o_1-1"],
    });
    expect(linkedOrderIds(invoice)).toEqual(["o_1", "o_2", "o_3"]);
    expect(w.groupedOutcomes.rows).toEqual([
      expect.objectContaining({ outcome: "issued", invoiceId: state?.id }),
    ]);
  });

  it("l'émission automatique coupée : l'avis de la facture est retenu (§ 8.8)", async () => {
    const w = groupedWorld(AT, { autopilot: false });
    seed(w, [order("o_1")]);

    await run(w);

    expect([...w.holds.rows.values()]).toEqual([
      expect.objectContaining({ legalEntityId: ENTITY.id, periodClosesAt: PERIOD.closesAt }),
    ]);
  });

  it("rejouée après émission : rien ne se refait", async () => {
    const w = groupedWorld(AT);
    seed(w, [order("o_1"), order("o_2")]);
    await run(w);

    expect(await run(w)).toEqual({ kind: "already_issued", payerCompanyId: "c_port" });
    expect(w.invoices.inserted).toHaveLength(1);
  });

  it("n'entrent que les commandes qui se factureraient seules, de ce payeur", async () => {
    const w = groupedWorld(AT);
    seed(w, [
      order("o_1"),
      order("o_2", { adjustmentPending: true }),
      order("o_3", { billedCompanyId: "c_autre" }),
      order("o_4", { paymentStatus: "refunded" }),
    ]);
    w.refunds.add("o_4", "re_4", 1_000);

    await run(w);

    expect(linkedOrderIds(w.invoices.inserted[0])).toEqual(["o_1"]);
  });

  it("aucune commande : l'issue `empty` s'écrit quand même (§ 8.3)", async () => {
    const w = groupedWorld(AT);

    expect(await run(w)).toEqual({ kind: "empty", payerCompanyId: "c_port" });
    expect(w.groupedOutcomes.rows).toEqual([expect.objectContaining({ outcome: "empty" })]);
    expect(w.invoices.inserted).toHaveLength(0);
  });
});

describe("CardGroupedPayerInvoicing — l'arrondi (BT-114, § 8.12)", () => {
  const tiny = (id: string) =>
    order(id, {
      totalCents: 11,
      billableCents: 11,
      chargedCents: 11,
      frozen: tinyFrozen(`ORD-${id}`, paris("2026-09-11")),
    });

  it("la TVA du total ne retombe pas sur celle des commandes : émise, l'arrondi rapproche le TTC de l'encaissé", async () => {
    const w = groupedWorld(AT);
    seed(w, [tiny("o_1"), tiny("o_2"), tiny("o_3")]);

    const issue = await run(w);

    // 3 × 11 c encaissés ; la facture : 30 c HT + 2 c de TVA = 32 c TTC.
    expect(issue).toMatchObject({ kind: "issued" });
    const invoice = w.invoices.inserted[0];
    expect(invoice?.toState().vat.totalCents).toBe(32);
    expect(invoice?.toState().prepayment).toMatchObject({ amountCents: 33, roundingCents: 1 });
    expect(invoice?.isAcquitted).toBe(true);
  });
});

describe("CardGroupedPayerInvoicing — refusée, jamais levée", () => {
  // Un facturable qui ne retombe pas sur le TTC du bon : une donnée fausse.
  const skewed = (id: string) => order(id, { billableCents: 999, chargedCents: 999 });

  it("une commande dont l'argent ne tombe pas juste : signalée, chaque commande rangée pour sa facture seule", async () => {
    const w = groupedWorld(AT);
    seed(w, [order("o_1"), skewed("o_2"), order("o_3")]);

    const issue = await run(w);

    expect(issue).toMatchObject({ kind: "blocked" });
    expect(w.invoices.inserted).toHaveLength(0);
    expect(w.groupedOutcomes.rows).toEqual([expect.objectContaining({ outcome: "blocked" })]);
    expect(
      w.events.published.filter((e) => e instanceof CardGroupedInvoiceBlockedEvent),
    ).toHaveLength(1);
    expect([...w.orderOutcomes.rows.keys()].sort()).toEqual(["o_1", "o_2", "o_3"]);
    expect(w.orderOutcomes.rows.get("o_1")?.message).toMatch(/diffère du facturable/u);
  });

  it("le même refus rejoué ne se rejournalise pas", async () => {
    const w = groupedWorld(AT);
    seed(w, [order("o_1"), skewed("o_2"), order("o_3")]);
    await run(w);
    await run(w);

    expect(
      w.events.published.filter((e) => e instanceof CardGroupedInvoiceBlockedEvent),
    ).toHaveLength(1);
  });
});

describe("CardGroupedPayerInvoicing — les remboursements déjà constatés (§ 8.2)", () => {
  const creditNotes = (w: ReturnType<typeof groupedWorld>) =>
    w.invoices.inserted.filter((piece) => piece.isCreditNote);
  const signals = (w: ReturnType<typeof groupedWorld>) =>
    w.events.published.filter((e) => e instanceof RefundNotCreditedEvent);

  it("un retour remboursé avant la clôture : un avoir de son montant, qui ne cite que sa commande", async () => {
    const w = groupedWorld(AT);
    seed(w, [order("o_1"), order("o_2")]);
    w.refunds.add("o_2", "re_1", 300);

    await run(w);

    const [note] = creditNotes(w);
    expect(note?.toState().vat.totalCents).toBe(300);
    expect(note?.toState().vat.categories.map((category) => category.rate)).toEqual([5.5]);
    expect(linkedOrderIds(note)).toEqual(["o_2"]);
    expect(w.refunds.rows[0]).toMatchObject({ reconciled: true, creditNoteId: note?.id });
    expect(signals(w)).toEqual([]);
  });

  /** Émise sans remboursement, puis les remboursements constatés après, commande par commande. */
  async function refundedAfter(
    refunds: readonly (readonly [string, string, number])[],
  ): Promise<ReturnType<typeof groupedWorld>> {
    const w = groupedWorld(AT);
    seed(w, [order("o_1"), order("o_2")]);
    await run(w);
    for (const [orderId, refundId, cents] of refunds) {
      w.refunds.add(orderId, refundId, cents);
    }
    await w.reconciler.reconcile("o_1");
    await w.reconciler.reconcile("o_2");
    return w;
  }

  it("🔴 un remboursement de A ne consomme pas la part de B : au-delà de sa part, signalé, jamais tronqué", async () => {
    const w = await refundedAfter([
      ["o_1", "re_a1", 1_000],
      ["o_1", "re_a2", 500],
      ["o_2", "re_b", 1_000],
    ]);

    // A rend toute sa part (1 000 c) ; ses 500 c de plus ne passent pas, alors
    // que la facture porterait encore 1 000 c — ceux de B, qui les récupère.
    expect(creditNotes(w).map((note) => note.toState().vat.totalCents)).toEqual([1_000, 1_000]);
    expect(creditNotes(w).map((note) => linkedOrderIds(note))).toEqual([["o_1"], ["o_2"]]);
    expect(signals(w)).toEqual([
      expect.objectContaining({ orderId: "o_1", amountCents: 500, reason: "exceeds_invoice" }),
    ]);
    expect(w.refunds.rows.find((row) => row.refundId === "re_a2")?.reconciled).toBe(false);
  });

  it("le dernier avoir d'une commande prend le reste exact de sa part, base et TVA", async () => {
    const w = await refundedAfter([
      ["o_1", "re_1", 333],
      ["o_1", "re_2", 667],
    ]);

    const notes = creditNotes(w).map((note) => note.toState().vat);
    expect(notes).toHaveLength(2);
    expect(notes.reduce((sum, vat) => sum + vat.taxableBaseCents, 0)).toBe(948);
    expect(notes.reduce((sum, vat) => sum + vat.vatCents, 0)).toBe(52);
  });
});
