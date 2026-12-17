import { E2E_STAFF_ID, jsonBody, type E2eContext } from "../e2e-harness.js";
import { company, EVENT_ROOT as ROOT, manage } from "../folie-event-scene.js";
import { INTENT_KEY, freshIntent } from "../intent-key.js";
import { routeKey, STAFF, type ScenarioSet } from "./scenario.js";

const EVENT = { title: { fr: "Années 80" }, venueId: null, themeId: null };
const THEME = { name: "Années 80", posterUrl: null, text: null };

/** Une société en service, ouverte à l'opérateur ; son identifiant. */
async function managedCompany(ctx: E2eContext, siren: string): Promise<string> {
  const id = await company(ctx, `Société ${siren}`, siren);
  await manage(ctx, E2E_STAFF_ID, [id]);
  return id;
}

export const FOLIE_EVENT_SCENARIOS: ScenarioSet = {
  [routeKey("folie-event/programme/venue/http/admin-event-venues.controller.ts", "declare")]:
    async ({ ctx }) => ({
      sub: STAFF,
      path: `${ROOT}/venues`,
      body: {
        legalEntityId: await managedCompany(ctx, "552100554"),
        name: "La Terrasse",
        address: {
          line1: "Front de neige",
          line2: "",
          postalCode: "73700",
          city: "Bourg",
          countryCode: "FR",
        },
        maxAttendance: 800,
      },
    }),
  [routeKey("folie-event/programme/theme/http/admin-event-themes.controller.ts", "declare")]:
    async ({ ctx }) => ({
      sub: STAFF,
      path: `${ROOT}/themes`,
      body: { legalEntityId: await managedCompany(ctx, "552100554"), ...THEME },
    }),
  [routeKey("folie-event/programme/theme/http/admin-event-themes.controller.ts", "duplicate")]:
    async ({ ctx }) => {
      const source = await ctx
        .asSub(STAFF)
        .post(`${ROOT}/themes`)
        .set(INTENT_KEY, freshIntent())
        .send({ legalEntityId: await managedCompany(ctx, "552100554"), ...THEME })
        .expect(201);
      return {
        sub: STAFF,
        path: `${ROOT}/themes/${jsonBody<{ id: string }>(source).id}/duplicate`,
        body: { legalEntityId: await managedCompany(ctx, "732829320") },
      };
    },
  [routeKey("folie-event/programme/event/http/admin-ticketed-events.controller.ts", "draft")]:
    async ({ ctx }) => ({
      sub: STAFF,
      path: `${ROOT}/events`,
      body: { legalEntityId: await managedCompany(ctx, "552100554"), ...EVENT },
    }),
  [routeKey("folie-event/programme/event/http/admin-ticketed-events.controller.ts", "duplicate")]:
    async ({ ctx }) => {
      const legalEntityId = await managedCompany(ctx, "552100554");
      const source = await ctx
        .asSub(STAFF)
        .post(`${ROOT}/events`)
        .set(INTENT_KEY, freshIntent())
        .send({ legalEntityId, ...EVENT })
        .expect(201);
      return {
        sub: STAFF,
        path: `${ROOT}/events/${jsonBody<{ id: string }>(source).id}/duplicate`,
        body: { legalEntityId, day: null, venueId: null },
      };
    },
};
