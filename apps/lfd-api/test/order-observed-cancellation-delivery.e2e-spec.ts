/**
 * **L'annulation constatée d'une livraison posée sur une tournée**
 * (`plan-pointage-avant-facture.md`, § 29 V1, § 30) : un arrêt vivant refuse,
 * et la sortie dépend de la tournée — la retirer au dépôt (« Retirer de la
 * tournée », « Décharger » d'abord un bac chargé), ou constater l'arrêt d'une
 * tournée partie. Rien n'est écrit.
 *
 * Elle prouve aussi qu'un arrêt existe AVANT l'inscription : une livraison
 * passée se compose dès qu'elle est attendue ce jour-là (`AssignDeliveryStopHandler`).
 */
import { OrderStatus } from "../src/platform/database/client/client.js";
import { bootstrapE2e, serviceDay, type E2eContext } from "./e2e-harness.js";
import { ADMIN_VERIFIER_OVERRIDE, forgetCustomer } from "./delivery-rounds-scene.js";
import { composedOrder, declareBins, depart, loadBin } from "./delivery-loading-scene.js";
import { cancellationRowOf, previewObserved } from "./order-observed-cancellation-scene.js";

const DAY = serviceDay();

let ctx: E2eContext;

beforeAll(async () => {
  ctx = await bootstrapE2e({ overrides: [ADMIN_VERIFIER_OVERRIDE] });
});

afterAll(async () => {
  await ctx.close();
});

beforeEach(async () => {
  await ctx.reset();
  forgetCustomer();
});

describe("une livraison sur une tournée au dépôt, son bac chargé", () => {
  it("refus qui nomme la tournée et la sortie, rien n'est écrit", async () => {
    const { roundId, order } = await composedOrder(ctx, DAY, "Kangoo");
    const [binId] = await declareBins(ctx, order.id, 1);
    await loadBin(ctx, roundId, { binId: binId ?? "" }).expect(204);

    const preview = await previewObserved(ctx, order.id, "not_delivered_by_us");

    expect(preview).toMatchObject({ kind: "refused", code: "orders.observed_cancel.live_stop" });
    expect(preview.kind === "refused" ? preview.message : "").toContain("« Kangoo »");
    expect(preview.kind === "refused" ? preview.message : "").toContain(
      "« Retirer de la tournée », dans les Tournées",
    );
    expect(preview.kind === "refused" ? preview.message : "").toContain("« Décharger »");
    expect((await cancellationRowOf(ctx, order.id)).status).toBe(OrderStatus.placed);
  });
});

describe("une livraison sur une tournée partie", () => {
  it("refus qui renvoie aux Arrêts ouverts", async () => {
    const { roundId, order } = await composedOrder(ctx, DAY, "Kangoo");
    const [binId] = await declareBins(ctx, order.id, 1);
    await loadBin(ctx, roundId, { binId: binId ?? "" }).expect(204);
    expect((await depart(ctx, roundId)).status).toBe(204);

    const preview = await previewObserved(ctx, order.id, "not_delivered_by_us");

    expect(preview).toMatchObject({ kind: "refused", code: "orders.observed_cancel.live_stop" });
    expect(preview.kind === "refused" ? preview.message : "").toContain(
      "Constatez d'abord l'arrêt (Rapportée) dans les Arrêts ouverts",
    );
  });
});
