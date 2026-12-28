import { DirectUnitOfWork } from "../../../../../platform/database/__tests__/direct-unit-of-work.js";
import { Scopes } from "../../../offers/application/__tests__/offer-doubles.js";
import { Notifier } from "../../../purchase/application/__tests__/purchase-doubles.js";
import { Names } from "../../../registration/application/__tests__/registration-doubles.js";
import { GuestDesk } from "../../../shared/application/guest-desk.js";
import { SET_ASIDE_AFTER_FAILURES } from "../../domain/cancellation-refund-failure.js";
import {
  DueCancellationRefundsReader,
  type DueCancellationRefund,
} from "../../domain/ports/due-cancellation-refunds.reader.js";
import { CancellationRefundFailures } from "../cancellation-refund-failures.js";
import { EventCancellationRefunds } from "../event-cancellation-refunds.js";
import { Failures } from "./failure-doubles.js";
import { refundScene } from "./refund-scene.js";

const HOUR_MS = 60 * 60 * 1000;

/** Les commandes dues, sans celles que l'exécuteur a mises de côté. */
class DueUnlessSetAside extends DueCancellationRefundsReader {
  constructor(
    private readonly inner: DueCancellationRefundsReader,
    private readonly failures: Failures,
  ) {
    super();
  }

  async next(limit: number): Promise<readonly DueCancellationRefund[]> {
    const due = await this.inner.next(limit);
    return due.filter(
      (o) =>
        this.failures.rows.get(`${o.eventCancellationId}:${o.purchaseId}`)?.isSetAside !== true,
    );
  }
}

/** Les commandes dues, comme en base : une commande qui a sa décision pour l'annulation n'en est plus. */
class DueFromDecisions extends DueCancellationRefundsReader {
  constructor(
    private readonly orders: readonly DueCancellationRefund[],
    private readonly decided: () => readonly {
      purchaseId: string;
      eventCancellationId: string | null;
    }[],
  ) {
    super();
  }

  next(limit: number): Promise<readonly DueCancellationRefund[]> {
    const done = new Set(
      this.decided().map((d) => `${String(d.eventCancellationId)}:${d.purchaseId}`),
    );
    return Promise.resolve(
      this.orders
        .filter((o) => !done.has(`${o.eventCancellationId}:${o.purchaseId}`))
        .slice(0, limit),
    );
  }
}

async function executorScene(progressedAgoMs = 0) {
  const scene = await refundScene(2);
  const at = scene.clock.now();
  const order: DueCancellationRefund = {
    eventCancellationId: "ec1",
    purchaseId: scene.purchaseId,
    eventId: "e1",
    legalEntityId: "arcs",
    decidedBy: "staff-1",
    progressedAt: new Date(at.getTime() - progressedAgoMs),
  };
  const notifier = new Notifier();
  const desk = new GuestDesk(
    new Scopes(["arcs"]),
    new Names(),
    scene.journal,
    new DirectUnitOfWork(),
  );
  const failures = new Failures();
  const executor = new EventCancellationRefunds(
    new DueUnlessSetAside(new DueFromDecisions([order], () => scene.decisions.rows), failures),
    scene.refunds,
    desk,
    notifier,
    new CancellationRefundFailures(failures, desk, notifier),
  );
  return { ...scene, at, executor, notifier, failures };
}

describe("EventCancellationRefunds — l'exécuteur d'une soirée annulée (plan-e5 § 6.4)", () => {
  it("rembourse chaque commande due : billets annulés avec la soirée, montant exact, décision de l'annulation", async () => {
    const scene = await executorScene();

    expect(await scene.executor.run(scene.at)).toEqual({ refunded: 1, failed: 0 });

    expect(scene.cardRefunds.amounts).toEqual([
      expect.objectContaining({
        amountCents: 3000,
        reason: "event_cancelled",
        requestedBy: "staff-1",
      }),
    ]);
    const states = scene.tickets.rows.map((t) => t.snapshot());
    expect(states.map(({ state, cancellationReason }) => [state, cancellationReason])).toEqual([
      ["cancelled", "event_cancelled"],
      ["cancelled", "event_cancelled"],
    ]);
    expect(scene.decisions.rows).toEqual([
      expect.objectContaining({
        reason: "event_cancelled",
        scope: "whole_purchase",
        eventCancellationId: "ec1",
        decidedBy: "staff-1",
      }),
    ]);
    expect(scene.journal.facts).toMatchObject([
      {
        type: "folie_event_purchase.refunded",
        payload: { reason: "event_cancelled", scope: "whole_purchase", amountCents: 3000 },
      },
    ]);
    expect(scene.mail.queued.map(({ template }) => template)).toContain(
      "folie-event.event-cancelled",
    );
  });

  it("repris après coup, il ne rembourse pas deux fois la même commande", async () => {
    const scene = await executorScene();
    await scene.executor.run(scene.at);

    expect(await scene.executor.run(scene.at)).toEqual({ refunded: 0, failed: 0 });
    expect(scene.cardRefunds.amounts).toHaveLength(1);
  });

  it("un billet entré reste entré, seul l'autre se rend (question 4)", async () => {
    const scene = await executorScene();
    scene.tickets.rows[0]?.markEntered(scene.at, "door-1");

    await scene.executor.run(scene.at);

    expect(scene.cardRefunds.amounts).toEqual([expect.objectContaining({ amountCents: 1500 })]);
    expect(scene.decisions.rows[0]?.scope).toBe("tickets");
    expect(scene.tickets.rows[0]?.snapshot().state).toBe("used");
  });

  it("un billet déjà rendu par une décision n'est pas redemandé", async () => {
    const scene = await executorScene();
    const [firstId] = scene.ticketIds;
    await scene.refund(firstId === undefined ? [] : [firstId]);

    await scene.executor.run(scene.at);

    expect(scene.cardRefunds.amounts.map(({ amountCents }) => amountCents)).toEqual([1500, 1500]);
    expect(scene.decisions.rows[1]?.lines.map(({ ticketId }) => ticketId)).not.toContain(firstId);
  });

  it("un refus de payment n'écrit pas de décision et n'arrête pas le passage ; pas de cloche avant une heure", async () => {
    const scene = await executorScene(HOUR_MS / 2);
    scene.cardRefunds.refusal = new RangeError("au-delà du reste");

    expect(await scene.executor.run(scene.at)).toEqual({ refunded: 0, failed: 1 });

    // Les doubles en mémoire ne se défont pas : l'annulation des billets défaite se voit à l'e2e.
    expect(scene.decisions.rows).toEqual([]);
    expect(scene.notifier.notices).toEqual([]);
  });

  it("à l'arrêt depuis plus d'une heure : la cloche sonne pour qui tient les remboursements", async () => {
    const scene = await executorScene(2 * HOUR_MS);
    scene.cardRefunds.refusal = new RangeError("au-delà du reste");

    await scene.executor.run(scene.at);

    expect(scene.notifier.notices).toEqual([
      expect.objectContaining({
        kind: "folie_event_cancellation.stalled",
        audience: "folie_event_refunds:read",
      }),
    ]);
  });

  it("chaque refus est compté ; au cinquième, la commande sort du balayage et la cloche sonne une fois", async () => {
    const scene = await executorScene(HOUR_MS / 2);
    scene.cardRefunds.refusal = new RangeError("au-delà du reste");

    for (let pass = 1; pass < SET_ASIDE_AFTER_FAILURES; pass += 1) {
      await scene.executor.run(scene.at);
    }
    expect(scene.notifier.notices).toEqual([]);
    expect(await scene.executor.run(scene.at)).toEqual({ refunded: 0, failed: 1 });

    expect(scene.failures.rows.get(`ec1:${scene.purchaseId}`)?.snapshot()).toMatchObject({
      failures: SET_ASIDE_AFTER_FAILURES,
      lastError: "au-delà du reste",
      setAsideAt: scene.at,
    });
    expect(scene.notifier.notices).toEqual([
      expect.objectContaining({
        kind: "folie_event_cancellation.refund_set_aside",
        audience: "folie_event_refunds:read",
      }),
    ]);
    // Mise de côté, elle n'est plus reprise : ni échec de plus, ni seconde cloche.
    expect(await scene.executor.run(scene.at)).toEqual({ refunded: 0, failed: 0 });
    expect(scene.notifier.notices).toHaveLength(1);
  });
});
