import { CompanyAccessRepository } from "../../src/folie-event/programme/access/domain/ports/company-access.repository.js";
import { UnitOfWork } from "../../src/platform/database/unit-of-work.js";
import { E2E_STAFF_ID, jsonBody, type E2eContext } from "../e2e-harness.js";
import { INTENT_KEY, freshIntent } from "../intent-key.js";
import { routeKey, STAFF, type ScenarioSet } from "./scenario.js";

const ROOT = "/folie-event/admin";
const THEME = { name: "Années 80", posterUrl: null, text: null };

/** Une société en service, ouverte à l'opérateur ; son identifiant. */
async function managedCompany(ctx: E2eContext, siren: string): Promise<string> {
  const response = await ctx
    .asSub(STAFF)
    .post("/admin/accounting/legal-entities")
    .set(INTENT_KEY, freshIntent())
    .send({
      name: `Société ${siren}`,
      legalForm: "SAS",
      siren,
      rcs: `Chambéry B ${siren}`,
      shareCapitalCents: 1_000_000,
      vatNumber: "",
      address: {
        line1: "12 rue du Fournil",
        line2: "",
        postalCode: "73000",
        city: "Chambéry",
        countryCode: "FR",
      },
    })
    .expect(201);
  const { id } = jsonBody<{ id: string }>(response);
  const accesses = ctx.app.get(CompanyAccessRepository, { strict: false });
  await ctx.app.get(UnitOfWork).run(async () => {
    const access = await accesses.load(E2E_STAFF_ID);
    access.grant({ id, name: id, inService: true }, { name: STAFF, active: true });
    await accesses.save(access, new Date());
  });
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
};
