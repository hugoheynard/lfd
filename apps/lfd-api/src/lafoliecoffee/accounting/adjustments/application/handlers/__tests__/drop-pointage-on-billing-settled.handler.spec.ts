import { RecordingPublisher } from "../../../../../../platform/events/__tests__/recording-publisher.js";
import { FixedClock } from "../../../../../../platform/time/fixed-clock.js";
import { OrderSettlementPayloadError } from "../../../../../orders/domain/errors/order-settlement-payload.error.js";
import { MemoryPointages, StepRowsLock, type Steps } from "../../__tests__/pointage-doubles.js";
import { PointageFall } from "../../services/pointage-fall.js";
import { DropPointageOnBillingSettled } from "../drop-pointage-on-billing-settled.handler.js";

/** Instants comparés entre eux seulement, jamais au mur. */
const NOW = new Date(1_900_000_000_000);

function harness() {
  const steps: Steps = { log: [] };
  const pointages = new MemoryPointages(steps);
  const events = new RecordingPublisher();
  const handler = new DropPointageOnBillingSettled(
    new PointageFall(pointages, new StepRowsLock(steps), events),
    new FixedClock(NOW),
  );
  const deliver = (write: string) =>
    handler.handle({
      eventId: "ev1",
      type: "order.billing_settled",
      payload: { orderId: "o1", write, billableTotalCents: 1_000, settledOn: "2026-03-03" },
    });
  return { steps, pointages, events, deliver };
}

describe("DropPointageOnBillingSettled — un solde corrigé fait tomber le pointage", () => {
  it("corrigé : sous le verrou de la commande, le pointage tombe et se journalise", async () => {
    const h = harness();
    const live = h.pointages.seed("o1", new Date(NOW.getTime() - 3_600_000));

    await h.deliver("corrected");

    expect(h.steps.log).toEqual(["lock:rows:o1", "read:pointages:o1", "retract:o1"]);
    expect(live.retraction).toEqual({ at: NOW, byStaffId: null, cause: "settlement_corrected" });
    expect(h.events.factTypes()).toEqual(["order_pointage.retracted"]);
  });

  it("posé : rien ne tombe — un bon remis sans solde ne se pointe pas", async () => {
    const h = harness();
    h.pointages.seed("o1", new Date(NOW.getTime() - 3_600_000));

    await h.deliver("closed");

    expect(h.pointages.liveOrderIds()).toEqual(["o1"]);
    expect(h.steps.log).toEqual([]);
  });

  it("corrigé, sans pointage : rien à retirer, rien à journaliser", async () => {
    const h = harness();

    await h.deliver("corrected");

    expect(h.events.traced).toEqual([]);
  });

  it("un payload hors forme lève : faute d'émetteur, jamais avalée", async () => {
    const h = harness();

    await expect(h.deliver("other")).rejects.toThrow(OrderSettlementPayloadError);
  });
});
