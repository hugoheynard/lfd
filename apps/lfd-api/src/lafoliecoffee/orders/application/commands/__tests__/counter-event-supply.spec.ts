import type { CounterParticularOrderPayload } from "@lfd/backoffice-contracts";

import { IntentKeyReusedError } from "../../../../../platform/intent/intent-errors.js";
import { EventOrderNotPermittedError } from "../../../domain/errors/event-order-errors.js";
import { EstimateParticularOrderAtCounterQuery } from "../../queries/estimate-particular-order-at-counter.query.js";
import { PlaceParticularOrderAtCounterCommand } from "../place-particular-order-at-counter.command.js";
import { STAFF, counterPayload, counterScene } from "./counter-particular-scene.js";

/**
 * **La commande partie du bon d'un événement** : jugée avant d'être composée, rattachée
 * dans la transaction qui l'écrit, sous un droit de plus.
 */

const KEY = "0b6f1c1e-8d1f-4c7a-9a55-6d1c2b7e9f02";
const REQUEST = { eventId: "evt_1", purchaseOrderId: "bon_1", day: "2026-09-01" };

function fromEvent(eventPurchaseOrderId = "bon_1"): CounterParticularOrderPayload {
  return counterPayload({
    settlement: { venue: "billed_outside", eventId: "evt_1", eventPurchaseOrderId },
  });
}

const placing = (payload = fromEvent(), mayOrderForEvent = true) =>
  new PlaceParticularOrderAtCounterCommand(STAFF, payload, KEY, false, mayOrderForEvent);

describe("la commande partie du bon d'un événement", () => {
  it("porte son lieu, et se rattache au bon une fois écrite", async () => {
    const { handler, placed, purchaseOrders } = counterScene();

    const { id } = await handler.execute(placing());

    expect(placed[0]).toMatchObject({
      settlementVenue: "billed_outside",
      paymentStatus: "not_required",
      thirdPartyAppName: null,
    });
    expect(purchaseOrders.judged).toEqual([REQUEST]);
    expect(purchaseOrders.attached).toEqual([{ ...REQUEST, orderId: id, staffUserId: STAFF }]);
  });

  it("🔴 un bon refusé l'est avant toute composition, et rend la clé", async () => {
    const { handler, placed, purchaseOrders } = counterScene();
    purchaseOrders.refusal = { on: "judge", error: new Error("bon annulé") };

    await expect(handler.execute(placing())).rejects.toThrow("bon annulé");
    expect(placed).toEqual([]);

    purchaseOrders.refusal = null;
    await handler.execute(placing());
    expect(placed).toHaveLength(1);
  });

  it("🔴 un refus au rattachement remonte : aucun fait n'est publié", async () => {
    const { handler, published, purchaseOrders } = counterScene();
    purchaseOrders.refusal = { on: "attach", error: new Error("déjà commandé") };

    await expect(handler.execute(placing())).rejects.toThrow("déjà commandé");
    expect(published.published).toEqual([]);
  });

  it("rejouée avec sa clé, rend la même commande sans rejuger le bon", async () => {
    const { handler, placed, purchaseOrders } = counterScene();

    expect(await handler.execute(placing())).toEqual(await handler.execute(placing()));
    expect([placed.length, purchaseOrders.judged.length]).toEqual([1, 1]);
  });

  it("🔴 la même clé sur un autre bon est un autre geste", async () => {
    const { handler } = counterScene();
    await handler.execute(placing());

    await expect(handler.execute(placing(fromEvent("bon_2")))).rejects.toThrow(
      IntentKeyReusedError,
    );
  });

  it("🔴 sans le droit d'écrire les événements, ni passation ni estimation", async () => {
    const { handler, estimator, placed, purchaseOrders } = counterScene();

    await expect(handler.execute(placing(fromEvent(), false))).rejects.toThrow(
      EventOrderNotPermittedError,
    );
    await expect(
      estimator.execute(new EstimateParticularOrderAtCounterQuery(STAFF, fromEvent())),
    ).rejects.toThrow(EventOrderNotPermittedError);
    expect([placed, purchaseOrders.judged]).toEqual([[], []]);
  });

  it("l'estimation juge le bon, et ne rattache rien", async () => {
    const { estimator, purchaseOrders } = counterScene();

    const view = await estimator.execute(
      new EstimateParticularOrderAtCounterQuery(STAFF, fromEvent(), false, true),
    );

    expect(view.refusal).toBeNull();
    expect(purchaseOrders.judged).toEqual([REQUEST]);
    expect(purchaseOrders.attached).toEqual([]);
  });

  it("une autre saisie du comptoir ne demande rien aux événements, ni leur droit", async () => {
    const { handler, purchaseOrders } = counterScene();
    await handler.execute(placing(counterPayload(), false));
    expect([purchaseOrders.judged, purchaseOrders.attached]).toEqual([[], []]);
  });
});
