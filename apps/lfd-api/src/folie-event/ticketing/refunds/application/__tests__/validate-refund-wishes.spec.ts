import { STARTS } from "../../../registration/application/__tests__/registration-doubles.js";
import { RefundWish } from "../../domain/refund-wish.js";
import {
  RefundWishesOfSeveralEventsError,
  RefundWishNotFoundError,
} from "../../domain/refund-wish-errors.js";
import { wishScene } from "./wish-scene.js";

function two(ids: readonly string[]): readonly [string, string] {
  const [a, b] = ids;
  if (a === undefined || b === undefined) throw new RangeError("deux billets attendus");
  return [a, b];
}

/** Les demandes de la scène, par identifiant. */
function wishIdsOf(scene: Awaited<ReturnType<typeof wishScene>>): readonly string[] {
  return [...scene.wishes.rows.keys()];
}

describe("ValidateRefundWishesHandler — l'équipe valide en lot (plan-e5 § 12.5)", () => {
  it("deux demandes d'une commande : une décision « demande de l'acheteur », un montant, deux demandes accordées", async () => {
    const scene = await wishScene(2);
    const [a, b] = two(scene.ticketIds);
    await scene.ask(a);
    await scene.ask(b);

    await scene.validate(wishIdsOf(scene));

    expect(scene.cardRefunds.amounts).toEqual([
      expect.objectContaining({ amountCents: 3000, reason: "buyer_request" }),
    ]);
    expect(scene.decisions.rows).toEqual([
      expect.objectContaining({
        reason: "buyer_request",
        scope: "whole_purchase",
        decidedBy: "staff-1",
      }),
    ]);
    const decisionId = scene.decisions.rows[0]?.id;
    expect([...scene.wishes.rows.values()]).toEqual([
      expect.objectContaining({ state: "granted", decisionId, settledBy: "staff-1" }),
      expect.objectContaining({ state: "granted", decisionId, settledBy: "staff-1" }),
    ]);
    expect(scene.tickets.rows.map((ticket) => ticket.snapshot().cancellationReason)).toEqual([
      "refunded",
      "refunded",
    ]);
    expect(scene.journal.facts).toMatchObject([
      { type: "folie_event_purchase.refunded", payload: { reason: "buyer_request", tickets: 2 } },
    ]);
  });

  it("un billet entré depuis la demande : elle tombe, rien n'est rendu", async () => {
    const scene = await wishScene(2);
    const [a] = two(scene.ticketIds);
    await scene.ask(a);
    scene.tickets.rows[0]?.markEntered(scene.clock.now(), "pass-1");

    await scene.validate(wishIdsOf(scene));

    expect(scene.wishes.states()).toEqual(["ticket_used"]);
    expect(scene.decisions.rows).toEqual([]);
    expect(scene.cardRefunds.amounts).toEqual([]);
    expect(scene.journal.facts).toEqual([]);
  });

  it("la séance commencée : la demande tombe", async () => {
    const scene = await wishScene(2);
    await scene.ask(two(scene.ticketIds)[0]);
    scene.clock.set(STARTS);

    await scene.validate(wishIdsOf(scene));

    expect(scene.wishes.states()).toEqual(["session_started"]);
    expect(scene.decisions.rows).toEqual([]);
  });

  it("un billet déjà rendu par l'équipe : la demande tombe, sans second remboursement", async () => {
    const scene = await wishScene(2);
    const [a] = two(scene.ticketIds);
    await scene.ask(a);
    await scene.refund([a], "equipe");

    await scene.validate(wishIdsOf(scene));

    expect(scene.wishes.states()).toEqual(["ticket_refunded"]);
    expect(scene.cardRefunds.amounts).toHaveLength(1);
  });

  it("rejouée sous la même intention, ne refait rien", async () => {
    const scene = await wishScene(2);
    await scene.ask(two(scene.ticketIds)[0]);
    await scene.validate(wishIdsOf(scene), "v1");
    await scene.validate(wishIdsOf(scene), "v1");
    expect(scene.decisions.rows).toHaveLength(1);
  });

  it("une demande inconnue, ou d'une société hors du mur, refuse tout le lot", async () => {
    const scene = await wishScene(2, { companies: ["isere"] });
    await scene.ask(two(scene.ticketIds)[0]);
    await expect(scene.validate(wishIdsOf(scene))).rejects.toThrow(RefundWishNotFoundError);
    await expect(scene.validate(["inconnue"], "v2")).rejects.toThrow(RefundWishNotFoundError);
    expect(scene.wishes.states()).toEqual(["pending"]);
  });

  it("des demandes de deux événements : refusé, une soirée à la fois", async () => {
    const scene = await wishScene(2);
    await scene.ask(two(scene.ticketIds)[0]);
    const other = RefundWish.ask({
      id: "rw-other",
      ticket: {
        id: "tk-other",
        purchaseId: "p-other",
        legalEntityId: "arcs",
        eventId: "e-other",
        state: "valid",
        refunded: false,
        rescheduled: false,
        reissued: false,
        purchaseClosed: false,
      },
      hoursBefore: 0,
      startsAt: STARTS,
      at: scene.clock.now(),
    });
    await scene.wishes.add(other);

    await expect(scene.validate(wishIdsOf(scene))).rejects.toThrow(
      RefundWishesOfSeveralEventsError,
    );
    expect(scene.decisions.rows).toEqual([]);
  });
});

describe("ValidateRefundWishesHandler — après un report (plan-e5 § 6.3, q5 et § 12.5)", () => {
  /** Le report d'un billet de la scène : l'ancien annulé, son réémis à la nouvelle séance. */
  function reschedule(scene: Awaited<ReturnType<typeof wishScene>>, index: number): string {
    const before = scene.tickets.rows[index];
    const after = before?.rescheduleTo(
      {
        id: `re${String(index)}`,
        code: "JKMN2345",
        sessionId: "s9",
        startsAt: STARTS,
        venueName: null,
      },
      scene.clock.now(),
    );
    if (after === null || after === undefined) throw new RangeError("billet valide attendu");
    scene.tickets.rows.push(after);
    return after.id;
  }

  it("une demande en attente sur un billet reporté tombe, sans défaire le lot", async () => {
    const scene = await wishScene(2);
    const [a, b] = two(scene.ticketIds);
    await scene.ask(a);
    await scene.ask(b);
    reschedule(scene, 0);

    await scene.validate(wishIdsOf(scene));

    expect(scene.wishes.states()).toEqual(["session_rescheduled", "granted"]);
    expect(scene.cardRefunds.amounts).toEqual([expect.objectContaining({ amountCents: 1500 })]);
  });

  it("la demande du réémis se rend sous le motif du report, même sans délai d'événement", async () => {
    const scene = await wishScene(2, { hoursBefore: null });
    const reissued = reschedule(scene, 0);
    await scene.ask(reissued);

    await scene.validate(wishIdsOf(scene));

    expect([...scene.wishes.rows.values()]).toEqual([
      expect.objectContaining({ reason: "rescheduled_refund", state: "granted" }),
    ]);
    expect(scene.decisions.rows).toEqual([
      expect.objectContaining({ reason: "rescheduled_refund", scope: "tickets" }),
    ]);
    expect(scene.cardRefunds.amounts).toEqual([
      expect.objectContaining({ amountCents: 1500, reason: "rescheduled_refund" }),
    ]);
  });
});
