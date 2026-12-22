import { RecordingJournal } from "../../../../../platform/journal/__tests__/recording-journal.js";
import {
  FakeCardReader,
  MemoryOrderInvoices,
  MemoryRefunds,
} from "../../commands/__tests__/card-invoice-doubles.js";
import type { RetailRefund } from "../../../domain/ports/refunds-to-credit.js";
import {
  BREAD,
  JUICE,
  soldScene,
} from "../../../retail-sales/domain/services/__tests__/retail-invoice.fixture.js";
import { vatBreakdownOfSale } from "../../../retail-sales/domain/services/retail-invoice-vat.js";
import {
  issuance,
  issued,
  refundedParts,
} from "../../../retail-sales/application/__tests__/retail-invoice-world.js";
import { RefundReconciler } from "../refund-reconciler.js";
import { MemoryInvoiceOrderIds } from "./invoice-issuer-doubles.js";

const SCENE = soldScene({ lines: [BREAD, JUICE] });

function world() {
  const issuing = issuance();
  const refunds = new MemoryRefunds();
  const journal = new RecordingJournal();
  const reconciler = new RefundReconciler(
    new MemoryOrderInvoices(issuing.invoices),
    refunds,
    refunds.links,
    issuing.requests,
    new MemoryInvoiceOrderIds(),
    journal,
    issuing.events,
    issuing.clock,
    new FakeCardReader(issuing.invoices, refunds),
  );
  const add = (
    refundId: string,
    amountCents: number,
    nature: "return" | "adjustment",
    retail?: RetailRefund,
  ): void => {
    refunds.add("ord_1", refundId, amountCents, nature);
    refunds.rows = refunds.rows.map((row) =>
      row.refundId === refundId && retail !== undefined ? { ...row, retail } : row,
    );
  };
  return { ...issuing, refunds, journal, add, reconcile: () => reconciler.reconcile("ord_1") };
}

const movement = (cents: number, prior: readonly number[] = []): RetailRefund => {
  const part = refundedParts(SCENE.sale.toState().amounts, [...prior, cents]).at(-1);
  if (part === undefined) {
    throw new Error("un remboursement a sa part");
  }
  return { kind: "movement", part: vatBreakdownOfSale(part) };
};

describe("RefundReconciler — la facture d'un particulier", () => {
  it("crédite chaque mouvement à ses montants, l'ajustement d'après la vente compris", async () => {
    const w = world();
    const invoice = await issued(w, SCENE);
    w.add("re_1", 1_001, "return", movement(1_001));
    w.add("re_2", 200, "adjustment", movement(200, [1_001]));

    expect(await w.reconcile()).toBe(2);
    expect(await w.reconcile()).toBe(0);

    const notes = w.invoices.inserted.filter((piece) => piece.isCreditNote);
    expect(notes.map((note) => note.totalTtcCents)).toEqual([1_001, 200]);
    expect(notes.every((note) => note.toState().correctedInvoiceId === invoice.id)).toBe(true);
    expect(notes.map((note) => note.toState().buyerKind)).toEqual([
      "one_off_person",
      "one_off_person",
    ]);
    expect(w.journal.facts).toEqual([]);
  });

  it("l'avoir vaut le mouvement, même quand le remboursement est plus grand", async () => {
    const w = world();
    await issued(w, SCENE);
    w.add("re_1", 500, "adjustment", movement(300));
    expect(await w.reconcile()).toBe(1);
    expect(w.invoices.inserted.at(-1)?.totalTtcCents).toBe(300);
  });

  it("un ajustement absorbé avant la vente n'appelle aucun avoir", async () => {
    const w = world();
    await issued(w, SCENE);
    w.add("re_1", 400, "adjustment");
    expect(await w.reconcile()).toBe(0);
    expect(w.refunds.rows[0]).toMatchObject({ reconciled: true, creditNoteId: null });
  });

  it("sans mouvement encore, il attend : rien n'est noté, le passage suivant le reprend", async () => {
    const w = world();
    await issued(w, SCENE);
    w.add("re_1", 400, "adjustment", { kind: "untracked" });
    expect(await w.reconcile()).toBe(0);
    expect(w.refunds.rows[0]?.reconciled).toBe(false);
  });

  it("avant la facture, un ajustement d'après la vente reste à créditer", async () => {
    const w = world();
    w.add("re_1", 200, "adjustment", movement(200));
    expect(await w.reconcile()).toBe(0);
    expect(w.refunds.rows[0]?.reconciled).toBe(false);
    await issued(w, SCENE);
    expect(await w.reconcile()).toBe(1);
  });

  it("au-delà de ce que la facture porte encore : signalé, jamais tronqué", async () => {
    const w = world();
    await issued(w, SCENE);
    const total = SCENE.sale.toState().amounts.ttcCents;
    // Le premier a échoué après son avoir : la vente est entière, pas la facture.
    w.add("re_1", 1_000, "return", movement(1_000));
    await w.reconcile();
    w.add("re_2", total, "return", movement(total));
    expect(await w.reconcile()).toBe(0);
    expect(w.journal.types()).toEqual(["order.refund_not_credited"]);
  });
});
