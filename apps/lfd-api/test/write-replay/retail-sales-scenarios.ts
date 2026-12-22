import { daysAgo } from "../e2e-harness.js";
import { freshIntent, INTENT_KEY } from "../intent-key.js";
import { deliver, pay, retailOrder, sellingEntity, setStart } from "../retail-sales-scene.js";
import { routeKey, STAFF, staffOf, type ReplayWorld, type ScenarioSet } from "./scenario.js";
import { ENTITIES, today } from "./seeds.js";

const HTTP = "lafoliecoffee/accounting/retail-sales/http";

const BUYER = {
  name: "Camille Martin",
  addressLines: ["3 rue de Boigne", "73000 Chambéry"],
  countryCode: "FR",
  email: "camille@test.fr",
};

/** Une vente enregistrée ; rend le chemin de sa facture. */
async function soldInvoicePath(world: ReplayWorld): Promise<string> {
  await setStart(world.ctx, await sellingEntity(world.ctx), today(world)).expect(204);
  const order = await retailOrder(world.ctx);
  await pay(world.ctx, order);
  await deliver(world.ctx, order);
  return `/admin/accounting/orders/${order.id}/retail-invoice`;
}

/** Les ventes aux particuliers : la date de départ, « Réessayer », et leur facture. */
export const RETAIL_SALES_SCENARIOS: ScenarioSet = {
  [routeKey(`${HTTP}/admin-retail-sales-start.controller.ts`, "set")]: async (world) => ({
    sub: STAFF,
    path: `${ENTITIES}/${await sellingEntity(world.ctx)}/retail-sales-start`,
    body: { startsOn: today(world) },
  }),

  // Soldée avant la date de départ : le premier clic enregistre la vente, le
  // rejeu rend la même issue sans en écrire une seconde.
  [routeKey(`${HTTP}/admin-retail-sales.controller.ts`, "retry")]: async (world) => {
    const entityId = await sellingEntity(world.ctx);
    const order = await retailOrder(world.ctx);
    await pay(world.ctx, order);
    await deliver(world.ctx, order);
    await setStart(world.ctx, entityId, today(world)).expect(204);
    return { sub: STAFF, path: `/admin/accounting/retail-sales/${order.id}/retry`, body: {} };
  },

  // Passée la veille de la date de départ : seul le geste enregistre sa vente.
  [routeKey(`${HTTP}/admin-retail-sales.controller.ts`, "recordPast")]: async (world) => {
    await setStart(world.ctx, await sellingEntity(world.ctx), today(world)).expect(204);
    const order = await retailOrder(world.ctx, { placedAt: new Date(daysAgo(1)) });
    await pay(world.ctx, order);
    await deliver(world.ctx, order);
    return { sub: STAFF, path: `/admin/accounting/retail-sales/${order.id}/record-past`, body: {} };
  },

  [routeKey(`${HTTP}/admin-order-retail-invoice.controller.ts`, "establish")]: async (world) => ({
    sub: STAFF,
    path: await soldInvoicePath(world),
    body: BUYER,
  }),

  [routeKey(`${HTTP}/admin-order-retail-invoice.controller.ts`, "sendNotice")]: async (world) => {
    const path = await soldInvoicePath(world);
    await staffOf(world.ctx)().post(path).set(INTENT_KEY, freshIntent()).send(BUYER).expect(201);
    return { sub: STAFF, path: `${path}/notice`, body: {} };
  },
};
