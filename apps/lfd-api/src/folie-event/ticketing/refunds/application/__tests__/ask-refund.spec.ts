import { STARTS } from "../../../registration/application/__tests__/registration-doubles.js";
import {
  TicketAlreadyUsedError,
  TicketNotFoundError,
} from "../../../tickets/domain/ticket-errors.js";
import {
  BuyerRefundNotOfferedError,
  BuyerRefundWindowClosedError,
} from "../../domain/refund-wish-errors.js";
import { HOURS_BEFORE, wishScene } from "./wish-scene.js";

const HOUR_MS = 3_600_000;

function first(ids: readonly string[]): string {
  const [id] = ids;
  if (id === undefined) throw new RangeError("un billet attendu");
  return id;
}

describe("AskRefundHandler — l'acheteur demande le remboursement (plan-e5 § 12.5)", () => {
  it("dans le délai : une demande en attente ; le billet reste valable, rien n'est demandé à payment", async () => {
    const scene = await wishScene(2);
    const ticketId = first(scene.ticketIds);

    await scene.ask(ticketId);

    expect([...scene.wishes.rows.values()]).toEqual([
      expect.objectContaining({
        ticketId,
        purchaseId: scene.purchaseId,
        reason: "buyer_request",
        state: "pending",
        requestedAt: scene.clock.now(),
      }),
    ]);
    expect(scene.tickets.rows.map((ticket) => ticket.snapshot().state)).toEqual(["valid", "valid"]);
    expect(scene.cardRefunds.amounts).toEqual([]);
    expect(scene.decisions.rows).toEqual([]);
  });

  it("redemandée, rien de plus : une seule demande en attente par billet", async () => {
    const scene = await wishScene(2);
    const ticketId = first(scene.ticketIds);
    await scene.ask(ticketId);
    await scene.ask(ticketId);
    expect(scene.wishes.rows.size).toBe(1);
  });

  it("refusée quand l'événement ne l'accorde pas", async () => {
    const scene = await wishScene(2, { hoursBefore: null });
    await expect(scene.ask(first(scene.ticketIds))).rejects.toThrow(BuyerRefundNotOfferedError);
    expect(scene.wishes.rows.size).toBe(0);
  });

  it("le délai se juge à la demande : passé l'heure limite, refusée", async () => {
    const scene = await wishScene(2);
    scene.clock.set(new Date(STARTS.getTime() - HOURS_BEFORE * HOUR_MS));
    await expect(scene.ask(first(scene.ticketIds))).rejects.toThrow(BuyerRefundWindowClosedError);
  });

  it("un jeton absent, faux ou d'une autre commande répond comme un billet inconnu", async () => {
    const scene = await wishScene(2);
    const ticketId = first(scene.ticketIds);
    await expect(scene.ask(ticketId, null)).rejects.toThrow(TicketNotFoundError);
    await expect(scene.ask(ticketId, "purchase:autre.ok")).rejects.toThrow(TicketNotFoundError);
    await expect(scene.ask(ticketId, "faux")).rejects.toThrow(TicketNotFoundError);
    expect(scene.wishes.rows.size).toBe(0);
  });

  it("un billet entré ne se demande plus", async () => {
    const scene = await wishScene(2);
    const [ticket] = scene.tickets.rows;
    ticket?.markEntered(scene.clock.now(), "pass-1");
    await expect(scene.ask(first(scene.ticketIds))).rejects.toThrow(TicketAlreadyUsedError);
  });
});
