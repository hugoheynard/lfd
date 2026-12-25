/**
 * E2E du **manifeste d'un transfert** quand une commande porte le même article payé et
 * offert (`documentation/promotions/plan-une-seule-bouteille.md`, § 1) : une ligne par
 * article, à 5. Deux lignes du même article y perdraient les offertes en silence
 * (`skipDuplicates` sur le transfert, l'élément et l'article).
 *
 * Doublés : la signature staff, la carte routière et le trajet du transfert.
 */
import type { InternalTransferManifestView } from "@lfd/contracts";

import { RoadTravelTimeReader } from "../src/delivery/channels/commerce/index.js";
import { depart, loadBin } from "./delivery-loading-scene.js";
import { addVehicle, admin, ADMIN_VERIFIER_OVERRIDE } from "./delivery-rounds-scene.js";
import { MEASURED, ROAD_ROUTING_OVERRIDES, seedDeparture } from "./delivery-routing-scene.js";
import { bootstrapE2e, jsonBody, serviceDay, type E2eContext } from "./e2e-harness.js";
import {
  closePlan,
  declareTransferBins,
  FixedRoad,
  seedVillage,
  seedVillageOrder,
  VILLAGE_BREAD,
} from "./internal-transfer-scene.js";
import { giveApart } from "./order-gifts-scene.js";

const DAY = serviceDay();

let ctx: E2eContext;

beforeAll(async () => {
  ctx = await bootstrapE2e({
    overrides: [
      ADMIN_VERIFIER_OVERRIDE,
      ...ROAD_ROUTING_OVERRIDES,
      { token: RoadTravelTimeReader, value: new FixedRoad() },
    ],
  });
});

afterAll(async () => {
  await ctx.close();
});

beforeEach(async () => {
  await ctx.reset();
});

it("🔴 2 payés et 3 offerts : 5 au manifeste calculé, et 5 au manifeste figé au départ", async () => {
  await seedDeparture(ctx);
  await addVehicle(ctx, "Kangoo", MEASURED);
  const orderId = await seedVillageOrder(ctx, DAY, await seedVillage(ctx), [
    { sku: VILLAGE_BREAD.sku, quantity: 2 },
  ]);
  await giveApart(ctx, orderId, { offerId: "offer_1", sku: VILLAGE_BREAD.sku, quantity: 3 });
  await closePlan(ctx, DAY);
  const { id: transferId } = await ctx.prisma.deliveryInternalTransfer.findFirstOrThrow({
    where: { serviceDay: DAY },
    select: { id: true },
  });

  const manifest = jsonBody<InternalTransferManifestView>(
    await admin(ctx).get(`/admin/delivery/transfers/${transferId}/manifest`).expect(200),
  );
  expect(manifest.totals).toEqual([
    expect.objectContaining({ sku: VILLAGE_BREAD.sku, quantity: 5 }),
  ]);

  const round = await ctx.prisma.deliveryRound.findFirstOrThrow({ select: { id: true } });
  const [binId] = await declareTransferBins(ctx, transferId, 1);
  await loadBin(ctx, round.id, { binId: binId ?? "" }).expect(204);
  expect((await depart(ctx, round.id)).status).toBe(204);

  const frozen = await ctx.prisma.deliveryInternalTransferManifestLine.findMany({
    where: { transferId },
    select: { sku: true, quantity: true },
  });
  expect(frozen).toEqual([{ sku: VILLAGE_BREAD.sku, quantity: 5 }]);
});
