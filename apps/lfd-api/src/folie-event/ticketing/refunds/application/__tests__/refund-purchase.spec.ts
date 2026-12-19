import { TeamPurchaseNotFoundError } from "../../../purchase/domain/purchase-errors.js";
import { TicketAlreadyUsedError } from "../../../tickets/domain/ticket-errors.js";
import {
  PurchaseNotRefundableError,
  RefundTicketNotInPurchaseError,
  TicketAlreadyRefundedError,
} from "../../domain/refund-errors.js";
import { refundScene } from "./refund-scene.js";

function first(ids: readonly string[]): string {
  const [id] = ids;
  if (id === undefined) throw new RangeError("un billet attendu");
  return id;
}

describe("RefundPurchaseHandler — rembourser billet par billet (plan-e5 § 6.2)", () => {
  it("un billet sur deux : annulé, sa place rendue, payment saisi de son prix seul, la décision écrite", async () => {
    const scene = await refundScene(2);
    const ticketId = first(scene.ticketIds);

    await scene.refund([ticketId]);

    expect(scene.cardRefunds.amounts).toEqual([
      expect.objectContaining({ amountCents: 1500, nature: "return", reason: "team_gesture" }),
    ]);
    expect(scene.cardRefunds.remainders).toEqual([]);
    const states = scene.tickets.rows.map((ticket) => ticket.snapshot());
    expect(states.map(({ state, cancellationReason }) => [state, cancellationReason])).toEqual([
      ["cancelled", "refunded"],
      ["valid", null],
    ]);
    expect(scene.stock.taken).toBe(1);
    expect(scene.decisions.rows).toEqual([
      expect.objectContaining({
        purchaseId: scene.purchaseId,
        reason: "team_gesture",
        scope: "tickets",
        decidedBy: "staff-1",
        paymentRequestIds: ["rq-a1"],
        lines: [{ ticketId, amountCents: 1500, vatRatePercent: 5.5 }],
      }),
    ]);
    expect(scene.journal.facts).toMatchObject([
      {
        type: "folie_event_purchase.refunded",
        subjectId: scene.purchaseId,
        payload: { scope: "tickets", tickets: 1, amountCents: 1500 },
      },
    ]);
    expect(scene.mail.queued.map(({ template }) => template)).toContain(
      "folie-event.ticket-cancelled",
    );
  });

  it("tous les billets de la commande : la portée est la commande entière", async () => {
    const scene = await refundScene(2);
    await scene.refund(scene.ticketIds);
    expect(scene.decisions.rows[0]?.scope).toBe("whole_purchase");
    expect(scene.cardRefunds.amounts).toEqual([expect.objectContaining({ amountCents: 3000 })]);
  });

  it("deux gestes successifs : le second ne rend que son billet, un billet déjà rendu est refusé", async () => {
    const scene = await refundScene(2);
    const [a, b] = scene.ticketIds;
    if (a === undefined || b === undefined) throw new RangeError("deux billets attendus");
    await scene.refund([a], "k1");
    await scene.refund([b], "k2");
    expect(scene.cardRefunds.amounts.map(({ amountCents }) => amountCents)).toEqual([1500, 1500]);
    // Rendus en deux fois : aucune décision ne vise TOUS les billets, la commande n'est pas « annulée ».
    expect(scene.decisions.rows.map(({ scope }) => scope)).toEqual(["tickets", "tickets"]);

    await expect(scene.refund([a], "k3")).rejects.toThrow(TicketAlreadyRefundedError);
    expect(scene.cardRefunds.amounts).toHaveLength(2);
  });

  it("rejoué sous la même intention, le geste ne refait rien", async () => {
    const scene = await refundScene(2);
    const ticketId = first(scene.ticketIds);
    await scene.refund([ticketId], "k1");
    await scene.refund([ticketId], "k1");
    expect(scene.cardRefunds.amounts).toHaveLength(1);
    expect(scene.decisions.rows).toHaveLength(1);
  });

  it("un billet entré ne se rembourse pas, et payment n'est pas saisi", async () => {
    const scene = await refundScene(2);
    scene.tickets.rows[0]?.markEntered(scene.clock.now(), "door-1");
    await expect(scene.refund([first(scene.ticketIds)])).rejects.toThrow(TicketAlreadyUsedError);
    expect(scene.cardRefunds.amounts).toEqual([]);
    expect(scene.decisions.rows).toEqual([]);
  });

  it("un refus de payment remonte, et aucune décision n'est écrite", async () => {
    const scene = await refundScene(2);
    scene.cardRefunds.refusal = new RangeError("au-delà du reste");
    await expect(scene.refund([first(scene.ticketIds)])).rejects.toThrow("au-delà du reste");
    expect(scene.decisions.rows).toEqual([]);
    expect(scene.journal.facts).toEqual([]);
  });

  it("refuse un billet d'une autre commande, et une commande sans billet choisi", async () => {
    const scene = await refundScene(2);
    await expect(scene.refund(["tk-ailleurs"])).rejects.toThrow(RefundTicketNotInPurchaseError);
    await expect(scene.refund([], "k2")).rejects.toThrow(PurchaseNotRefundableError);
  });

  it("une commande payée sans place se rend entière : payment rend le reste, aucune ligne", async () => {
    const scene = await refundScene(2, ["arcs"], { cancelledEvent: true });
    expect(scene.ticketIds).toEqual([]);

    await scene.refund([]);

    expect(scene.cardRefunds.remainders).toMatchObject([
      { request: { reason: "paid_unfulfilled", schedule: "now", requestedBy: "staff-1" } },
    ]);
    expect(scene.cardRefunds.amounts).toEqual([]);
    expect(scene.decisions.rows).toEqual([
      expect.objectContaining({ reason: "paid_unfulfilled", scope: "whole_purchase", lines: [] }),
    ]);
    await expect(scene.refund([], "k2")).rejects.toThrow(PurchaseNotRefundableError);
  });

  it("une commande d'une société que la personne ne gère pas répond comme une inconnue", async () => {
    const scene = await refundScene(2, ["isere"]);
    await expect(scene.refund(scene.ticketIds)).rejects.toThrow(TeamPurchaseNotFoundError);
    await expect(scene.refund(scene.ticketIds, "k2", "inconnue")).rejects.toThrow(
      TeamPurchaseNotFoundError,
    );
    expect(scene.cardRefunds.amounts).toEqual([]);
  });
});
