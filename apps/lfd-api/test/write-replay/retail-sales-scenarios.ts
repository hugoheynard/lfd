import { deliver, pay, retailOrder, sellingEntity, setStart } from "../retail-sales-scene.js";
import { routeKey, STAFF, type ScenarioSet } from "./scenario.js";
import { ENTITIES, today } from "./seeds.js";

const HTTP = "lafoliecoffee/accounting/retail-sales/http";

/** Les ventes aux particuliers : la date de départ, et « Réessayer ». */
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
};
