import { invoiceScene } from "./invoice-scene.js";

/**
 * La facture d'une commande (`plan-e5.md`, § 12.5) : la vraie émission du
 * bloc `invoicing`, sur ses doublés ; la billetterie compose la demande et
 * note la pièce.
 */
describe("PurchaseInvoicing — la facture d'une commande payée", () => {
  it("émet une facture carte acquittée, vendue par Folie Events, une ligne par billet au prix payé", async () => {
    const scene = await invoiceScene(2);

    const outcome = await scene.invoicing.invoice(scene.purchaseId, scene.clock.now());

    expect(outcome.kind).toBe("issued");
    const [invoice] = scene.pieces.inserted;
    const state = invoice?.toState();
    expect(state).toMatchObject({
      issuingApplication: "folie-event",
      buyerKind: "one_off_person",
      prepayment: { amountCents: 3000 },
      paymentMeans: { code: "48" },
    });
    expect(state?.buyer.billingAddressLines).toEqual([
      "3 rue des Arcs",
      "73700 Bourg-Saint-Maurice",
      "FR",
    ]);
    expect(state?.vat.totalCents).toBe(3000);
    expect(state?.lines).toHaveLength(2);
    expect(scene.books.invoices).toEqual([
      expect.objectContaining({ purchaseId: scene.purchaseId, invoiceId: invoice?.id }),
    ]);
  });

  it("une commande déjà facturée ne prend pas un second numéro", async () => {
    const scene = await invoiceScene(1);
    await scene.invoicing.invoice(scene.purchaseId, scene.clock.now());

    const again = await scene.invoicing.invoice(scene.purchaseId, scene.clock.now());

    expect(again.kind).toBe("already_issued");
    expect(scene.pieces.inserted).toHaveLength(1);
  });

  it("refusée : rien n'est émis, la commande entre dans « Factures à reprendre », nommée", async () => {
    const scene = await invoiceScene(1);
    const purchase = scene.purchases.rows.get(scene.purchaseId);
    const selection = scene.selections.rows.get(purchase?.selectionId ?? "");
    if (selection === undefined) {
      throw new RangeError("sélection absente");
    }
    // Une commande payée avant que l'adresse ne soit demandée.
    scene.selections.rows.set(selection.id, { ...selection, billing: null });

    const first = await scene.invoicing.invoice(scene.purchaseId, scene.clock.now());
    await scene.invoicing.invoice(scene.purchaseId, scene.clock.now());

    expect(first).toEqual({
      kind: "refused",
      reasons: [expect.stringContaining("adresse de facturation")],
    });
    expect(scene.pieces.inserted).toEqual([]);
    expect(scene.books.refusals.get(scene.purchaseId)?.attempts).toBe(2);
  });

  it("un remboursement décidé avant la facture reçoit son avoir dans la même émission", async () => {
    const scene = await invoiceScene(2);
    await scene.refund([scene.ticketIds[0] ?? ""]);

    await scene.invoicing.invoice(scene.purchaseId, scene.clock.now());

    const [invoice, creditNote] = scene.pieces.inserted.map((piece) => piece.toState());
    expect(invoice?.vat.totalCents).toBe(3000);
    expect(creditNote).toMatchObject({ type: "381", correctedInvoiceId: invoice?.id });
    expect(creditNote?.vat.totalCents).toBe(1500);
    expect(scene.books.creditNotes).toHaveLength(1);
  });
});

describe("PurchaseCreditNotes — l'avoir d'un remboursement", () => {
  it("sans facture, aucun avoir : le billet annulé suffit", async () => {
    const scene = await invoiceScene(1);

    await scene.creditNotes.creditDecision({
      purchaseId: scene.purchaseId,
      legalEntityId: "arcs",
      decisionId: "rd1",
      amount: 1500,
      reason: "team_gesture",
      at: scene.clock.now(),
    });

    expect(scene.pieces.inserted).toEqual([]);
  });

  it("une commande facturée : l'avoir du montant rendu, motif de la décision", async () => {
    const scene = await invoiceScene(2);
    await scene.invoicing.invoice(scene.purchaseId, scene.clock.now());

    await scene.creditNotes.creditDecision({
      purchaseId: scene.purchaseId,
      legalEntityId: "arcs",
      decisionId: "rd1",
      amount: 1500,
      reason: "event_cancelled",
      at: scene.clock.now(),
    });

    const creditNote = scene.pieces.inserted[1]?.toState();
    expect(creditNote?.vat.totalCents).toBe(1500);
    expect(scene.books.creditNotes).toEqual([
      expect.objectContaining({ refundDecisionId: "rd1", purchaseId: scene.purchaseId }),
    ]);
  });

  it("au-delà de ce qui reste, l'avoir est refusé et nommé : le remboursement entier se défait", async () => {
    const scene = await invoiceScene(1);
    await scene.invoicing.invoice(scene.purchaseId, scene.clock.now());

    await expect(
      scene.creditNotes.creditDecision({
        purchaseId: scene.purchaseId,
        legalEntityId: "arcs",
        decisionId: "rd1",
        amount: 9999,
        reason: "team_gesture",
        at: scene.clock.now(),
      }),
    ).rejects.toThrow(/rien n'est rendu/u);
    expect(scene.books.creditNotes).toEqual([]);
  });
});
