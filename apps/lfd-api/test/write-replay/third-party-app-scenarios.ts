import { jsonBody } from "../e2e-harness.js";
import { INTENT_KEY, freshIntent } from "../intent-key.js";
import { routeKey, STAFF, staffOf, type ReplayWorld, type ScenarioSet } from "./scenario.js";

const CONTROLLER = "lafoliecoffee/third-party-apps/http/admin-third-party-apps.controller.ts";
const ROUTE = "/admin/third-party-apps";

/** Une application ajoutée par sa route, archivée si demandé. */
async function seededApp(world: ReplayWorld, archived: boolean): Promise<string> {
  const staff = staffOf(world.ctx);
  const { id } = jsonBody<{ id: string }>(
    await staff()
      .post(ROUTE)
      .set(INTENT_KEY, freshIntent())
      .send({ name: "Deliveroo" })
      .expect(201),
  );
  if (archived) {
    await staff().post(`${ROUTE}/${id}/archive`).set(INTENT_KEY, freshIntent()).expect(204);
  }
  return id;
}

/**
 * La liste des applications tierces (`commande-particulier-reglee-en-boutique.md`,
 * § 8.2) : rejoué avec la même intention, un geste rend la même réponse sans
 * se refaire — la création ne crée pas une seconde application, l'archivage
 * ne se refuse pas « déjà archivée ».
 */
export const THIRD_PARTY_APP_SCENARIOS: ScenarioSet = {
  [routeKey(CONTROLLER, "create")]: () =>
    Promise.resolve({ sub: STAFF, path: ROUTE, body: { name: "Uber Eats" } }),

  [routeKey(CONTROLLER, "rename")]: async (world) => ({
    sub: STAFF,
    path: `${ROUTE}/${await seededApp(world, false)}`,
    body: { name: "Deliveroo Paris" },
  }),

  [routeKey(CONTROLLER, "archive")]: async (world) => ({
    sub: STAFF,
    path: `${ROUTE}/${await seededApp(world, false)}/archive`,
    body: {},
  }),

  [routeKey(CONTROLLER, "unarchive")]: async (world) => ({
    sub: STAFF,
    path: `${ROUTE}/${await seededApp(world, true)}/unarchive`,
    body: {},
  }),
};
