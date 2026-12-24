/**
 * E2E du **mur entre sociétés dans le journal d'activité** (`GET /admin/activity`,
 * `documentation/folie-event/plan-e1.md`, § 6).
 *
 * Seul le vrai Postgres prouve que la page, le total et la recherche tiennent
 * le même mur, et qu'un accès retiré ferme à la requête suivante.
 */
import type { ActivityPageView } from "@lfd/backoffice-contracts";

import { ActivityRecorder } from "../src/lafoliecoffee/growth/domain/ports/activity-recorder.js";
import { CompanyAccessRepository } from "../src/folie-event/programme/access/domain/ports/company-access.repository.js";
import { UnitOfWork } from "../src/platform/database/unit-of-work.js";
import { ADMIN_VERIFIER_OVERRIDE } from "./delivery-rounds-scene.js";
import { bootstrapE2e, E2E_STAFF_ID, jsonBody, type E2eContext } from "./e2e-harness.js";

const ARCS = { id: "entity_arcs", name: "Les Arcs" };
const ISERE = { id: "entity_isere", name: "Val d'Isère" };
const GRANTED = "folie_event_company_access.granted";

let ctx: E2eContext;

beforeAll(async () => {
  ctx = await bootstrapE2e({ overrides: [ADMIN_VERIFIER_OVERRIDE] });
});

afterAll(async () => {
  await ctx.close();
});

beforeEach(async () => {
  await ctx.reset();
  const recorder = ctx.app.get(ActivityRecorder);
  for (const company of [ARCS, ISERE]) {
    await recorder.record({
      type: GRANTED,
      subjectType: "folie_event_company_access",
      subjectId: `person_${company.id}`,
      idempotencyKey: `${GRANTED}:${company.id}`,
      payload: {
        subjectLabel: "Marie Blanc",
        legalEntityId: company.id,
        legalEntity: company.name,
      },
    });
  }
  await recorder.record({
    type: "legal_entity.corrected",
    subjectType: "legal_entity",
    subjectId: ISERE.id,
    idempotencyKey: "legal_entity.corrected:1",
    payload: { subjectLabel: ISERE.name, name: ISERE.name },
  });
});

/** Les sociétés du lecteur, posées par l'agrégat. */
async function manage(companies: readonly { id: string; name: string }[]): Promise<void> {
  const accesses = ctx.app.get(CompanyAccessRepository, { strict: false });
  await ctx.app.get(UnitOfWork).run(async () => {
    const access = await accesses.load(E2E_STAFF_ID);
    for (const id of access.companyIds) {
      access.revoke(id);
    }
    for (const company of companies) {
      access.grant({ ...company, inService: true }, { name: "Admin", active: true });
    }
    await accesses.save(access, new Date());
  });
}

async function read(filters: Record<string, string> = {}): Promise<ActivityPageView> {
  const response = await ctx.asSub("staff-e2e").get("/admin/activity").query(filters).expect(200);
  return jsonBody<ActivityPageView>(response);
}

const companiesOf = (page: ActivityPageView): unknown[] =>
  page.events.filter((event) => event.type === GRANTED).map((e) => e.payload["legalEntityId"]);

describe("Le journal d'activité — le mur entre sociétés", () => {
  it("sans société, cache les faits de Folie Events et montre le reste", async () => {
    const page = await read();
    expect(companiesOf(page)).toEqual([]);
    expect(page.events.map((event) => event.type)).toContain("legal_entity.corrected");
    expect(await read({ module: "folie_event" })).toMatchObject({ events: [], total: 0 });
  });

  it("ne montre que les faits de ses sociétés, et l'accès retiré ferme aussitôt", async () => {
    await manage([ARCS]);
    const page = await read({ module: "folie_event" });
    expect(companiesOf(page)).toEqual([ARCS.id]);
    expect(page.total).toBe(1);

    await manage([]);
    expect((await read({ module: "folie_event" })).total).toBe(0);
  });

  it("ni la recherche, ni le type, ni le sujet ne contournent le mur", async () => {
    await manage([ARCS]);
    for (const filters of [
      { type: GRANTED, q: "isère" },
      { type: GRANTED, q: ISERE.id },
      { subjectType: "folie_event_company_access", subjectId: `person_${ISERE.id}` },
    ]) {
      expect(await read(filters)).toMatchObject({ events: [], total: 0 });
    }
  });
});
