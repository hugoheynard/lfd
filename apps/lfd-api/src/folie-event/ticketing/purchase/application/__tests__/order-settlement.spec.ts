import { TicketingKeysMissingError } from "../../../keys/domain/key-errors.js";
import { PaySelectionCommand } from "../pay-selection.js";
import { orderSubject } from "../purchase-subject.js";
import { LOCKED_EVENT } from "./purchase-doubles.js";
import { PAID_SESSION, purchaseScene } from "./purchase-scene.js";

async function paying(scene: ReturnType<typeof purchaseScene>, count = 2) {
  const opened = await scene.holding(count);
  const { purchaseId } = await scene.payer.execute(
    new PaySelectionCommand(opened.id, opened.secret),
  );
  return { opened, subject: orderSubject(purchaseId) };
}

describe("FolieEventOrderSettlement.onPaid (plan-e4 § 5.3)", () => {
  it("convertit les gardes et émet les billets, payés, au prix et au taux figés, une seule fois", async () => {
    const scene = purchaseScene();
    const { opened, subject } = await paying(scene);
    const from = scene.log.length;

    expect(await scene.settlement.onPaid(subject, "pay", 3000, "first")).toBe("applied");

    expect(scene.log.slice(from)).toEqual([
      "événement verrouillé",
      "commande verrouillée",
      "sélection verrouillée",
      "séance lue",
      "rang monté",
      "sélection écrite",
      "billets",
      "commande écrite",
    ]);
    expect(scene.tickets.rows.map((ticket) => ticket.snapshot().print)).toEqual([
      expect.objectContaining({ priceCents: 1500, vatRatePercent: 5.5, mention: "paid" }),
      expect.objectContaining({ priceCents: 1500, vatRatePercent: 5.5, mention: "paid" }),
    ]);
    expect(scene.paid.sold).toEqual([{ ticketTypeId: "t1", count: 2 }]);
    expect(scene.selections.rows.get(opened.id)?.state).toBe("paid");
    expect(scene.purchaseOf(opened.id).state).toBe("paid");
    expect(scene.stock.taken).toBe(2);

    expect(await scene.settlement.onPaid(subject, "pay", 3000, "first")).toBe("already_applied");
    expect(scene.tickets.rows).toHaveLength(2);
  });

  it("payée, la commande demande « vos billets » à l'acheteur : un QR par billet, son lien, sans IBAN, une seule fois", async () => {
    const scene = purchaseScene();
    const { opened, subject } = await paying(scene);
    await scene.settlement.onPaid(subject, "pay", 3000, "first");
    await scene.settlement.onPaid(subject, "pay", 3000, "first");
    const purchaseId = scene.purchaseOf(opened.id).id;

    expect(scene.mail.queued).toMatchObject([
      {
        template: "folie-event.tickets",
        idempotencyKey: `fe.purchase:${purchaseId}`,
        subjects: [{ type: "folie_event_order", id: purchaseId }],
        data: {
          paid: true,
          ticketsUrl: `https://fe.test/billets#purchase:${purchaseId}.ok`,
        },
      },
    ]);
    const data = JSON.stringify(scene.mail.queued[0]?.data);
    expect(data).not.toMatch(/iban|bic/iu);
    expect(scene.mail.queued[0]?.data).toMatchObject({ tickets: [{}, {}] });
  });

  it("refusée, la commande n'envoie pas de billets", async () => {
    const scene = purchaseScene();
    const { subject } = await paying(scene);
    scene.locks.event = { ...LOCKED_EVENT, cancelled: true };
    await scene.settlement.onPaid(subject, "pay", 3000, "first");
    expect(scene.mail.queued).toEqual([]);
  });

  it("sans clé, l'encaissement échoue avant toute écriture ; rejoué clé revenue, il émet", async () => {
    const scene = purchaseScene();
    const { opened, subject } = await paying(scene);
    scene.keys.ready = false;
    const from = scene.log.length;

    await expect(scene.settlement.onPaid(subject, "pay", 3000, "first")).rejects.toBeInstanceOf(
      TicketingKeysMissingError,
    );
    expect(scene.log.slice(from).filter((step) => step.includes("écrite"))).toEqual([]);
    expect(scene.tickets.rows).toHaveLength(0);
    expect(scene.purchaseOf(opened.id).state).toBe("open");

    scene.keys.ready = true;
    expect(await scene.settlement.onPaid(subject, "pay", 3000, "first")).toBe("applied");
    expect(scene.tickets.rows).toHaveLength(2);
  });

  it("refuse un complément : une commande n'a qu'un paiement", async () => {
    const scene = purchaseScene();
    const { subject } = await paying(scene);
    expect(await scene.settlement.onPaid(subject, "pay2", 500, "complement")).toBe("refused");
    expect(scene.tickets.rows).toHaveLength(0);
  });

  it("refuse une soirée annulée : places rendues, commande à rembourser, cloche et journal", async () => {
    const scene = purchaseScene();
    const { opened, subject } = await paying(scene);
    scene.locks.event = { ...LOCKED_EVENT, cancelled: true };

    expect(await scene.settlement.onPaid(subject, "pay", 3000, "first")).toBe("refused");

    expect(scene.stock.taken).toBe(0);
    expect(scene.tickets.rows).toHaveLength(0);
    expect(scene.purchaseOf(opened.id).state).toBe("paid_unfulfilled");
    expect(scene.notifier.notices.map(({ kind }) => kind)).toEqual([
      "folie_event_purchase.unfulfilled",
    ]);
    expect(scene.journal.facts.map(({ type }) => type)).toEqual([
      "folie_event_purchase.unfulfilled",
    ]);
    expect(scene.journal.facts[0]?.payload).toMatchObject({
      reason: "event_cancelled",
      totalCents: 3000,
    });
    expect(await scene.settlement.isCancelled(subject)).toBe(true);
  });

  it("le refus de la banque ne change rien : on réessaie sur la même intention", async () => {
    const scene = purchaseScene();
    const { opened, subject } = await paying(scene);
    await scene.settlement.onPaymentFailed(subject);
    expect(scene.selections.rows.get(opened.id)?.state).toBe("paying");
    expect(scene.purchaseOf(opened.id).state).toBe("open");
    expect(await scene.settlement.isCancelled(subject)).toBe(false);
  });
});

describe("Le paiement tardif (plan-e4 § 5.3, § 13 point 4)", () => {
  /** Le paiement est abandonné par le balayage, places rendues, puis la banque encaisse quand même. */
  async function abandoned(scene: ReturnType<typeof purchaseScene>) {
    const paid = await paying(scene);
    scene.advance(26);
    expect(await scene.sweeper.execute()).toEqual({ expired: 0, abandoned: 1, settled: 0 });
    expect(scene.stock.taken).toBe(0);
    return paid;
  }

  it("reprend les places s'il en reste, aux prix figés", async () => {
    const scene = purchaseScene();
    const { opened, subject } = await abandoned(scene);
    expect(await scene.settlement.onPaid(subject, "pay", 3000, "first")).toBe("applied");
    expect(scene.stock.taken).toBe(2);
    expect(scene.tickets.rows).toHaveLength(2);
    expect(scene.purchaseOf(opened.id)).toMatchObject({ state: "paid", overbooked: false });
  });

  it("sans place, sous « rembourser » : payée sans billets, refusée, cloche", async () => {
    const scene = purchaseScene();
    const { opened, subject } = await abandoned(scene);
    scene.paid.retakes = false;
    expect(await scene.settlement.onPaid(subject, "pay", 3000, "first")).toBe("refused");
    expect(scene.tickets.rows).toHaveLength(0);
    expect(scene.purchaseOf(opened.id).state).toBe("paid_unfulfilled");
    expect(scene.journal.facts.map(({ payload }) => payload["reason"])).toEqual(["no_seat"]);
  });

  it("sans place, sous « dépasser la jauge » : billets émis au-delà, dépassement noté, cloche", async () => {
    const scene = purchaseScene({
      ...PAID_SESSION,
      payment: { ...LATE_OVERBOOK },
    });
    const { opened, subject } = await abandoned(scene);
    scene.paid.retakes = false;
    expect(await scene.settlement.onPaid(subject, "pay", 3000, "first")).toBe("applied");
    expect(scene.log).toContain("places reprises au-delà de la jauge");
    expect(scene.tickets.rows).toHaveLength(2);
    expect(scene.purchaseOf(opened.id)).toMatchObject({ state: "paid", overbooked: true });
    expect(scene.notifier.notices.map(({ kind }) => kind)).toEqual([
      "folie_event_purchase.overbooked",
    ]);
  });
});

const LATE_OVERBOOK = {
  vatRate: PAID_SESSION.payment?.vatRate ?? null,
  holdMinutes: 10,
  latePaymentPolicy: "overbook" as const,
};

describe("Les issues de remboursement (plan-e5 § 6.1)", () => {
  /** Une issue réussie, avec la position que `payment` recalcule après l'avoir écrite. */
  function succeeded(subject: ReturnType<typeof orderSubject>, refundedCents: number) {
    return {
      kind: "succeeded" as const,
      refundId: "rf1",
      providerRef: "re_1",
      amountCents: refundedCents,
      currency: "eur",
      requestId: "rq1",
      position: {
        subject,
        chargedCents: 3000,
        refundedCents,
        refundedByNature: { return: refundedCents, adjustment: 0, unattributed: 0 },
        inFlightByForm: { remainder: 0, amount: 0, unattributed: 0 },
      },
    };
  }

  it("recopie la position de payment dans la projection de la commande, avec sa société", async () => {
    const scene = purchaseScene();
    const { opened, subject } = await paying(scene);
    await scene.settlement.onPaid(subject, "pay", 3000, "first");

    await scene.settlement.onRefundOutcome(subject, succeeded(subject, 1500));

    const { id, legalEntityId } = scene.purchaseOf(opened.id);
    expect([...scene.refunds.rows.values()]).toMatchObject([
      { purchaseId: id, legalEntityId, paidCents: 3000, refundedCents: 1500 },
    ]);
  });

  it("tout l'encaissé rendu, la commande passe remboursée ; un rendu partiel la laisse payée", async () => {
    const scene = purchaseScene();
    const { opened, subject } = await paying(scene);
    await scene.settlement.onPaid(subject, "pay", 3000, "first");

    await scene.settlement.onRefundOutcome(subject, succeeded(subject, 1500));
    expect(scene.purchaseOf(opened.id).state).toBe("paid");

    await scene.settlement.onRefundOutcome(subject, succeeded(subject, 3000));
    expect(scene.purchaseOf(opened.id).state).toBe("refunded");
  });

  it("un remboursement partiel n'annule pas la commande ; une décision sur toute la commande, si", async () => {
    const scene = purchaseScene();
    const { subject } = await paying(scene);
    await scene.settlement.onPaid(subject, "pay", 3000, "first");
    await scene.settlement.onRefundOutcome(subject, succeeded(subject, 1500));

    expect(await scene.settlement.isCancelled(subject)).toBe(false);

    scene.wholeRefunds.purchases.add(subject.id);
    expect(await scene.settlement.isCancelled(subject)).toBe(true);
  });
});
