/**
 * E2E du **mur entre sociétés** de Folie Event, sous `/folie-event/admin`
 * (`documentation/folie-event/plan-e1.md`, § 6, lot E1.1).
 *
 * Ce que ces e2e éprouvent et qu'aucun test unitaire ne peut prouver : le
 * périmètre se relit en base à chaque requête, il reste fermé tant que rien
 * n'est ouvert, et deux ouvertures simultanées n'écrivent qu'un fait.
 */
import type { FolieEventCompanyAccessView, FolieEventCompanyView } from "@lfd/backoffice-contracts";
import type { StaffResource } from "@lfd/backoffice-contracts";

import { ADMIN_VERIFIER_OVERRIDE } from "./delivery-rounds-scene.js";
import { bootstrapE2e, E2E_STAFF_ID, jsonBody, type E2eContext } from "./e2e-harness.js";
import { INTENT_KEY, freshIntent } from "./intent-key.js";

const ACCESS = "/folie-event/admin/company-access";
const MINE = "/folie-event/admin/companies";
const ENTITIES = "/admin/accounting/legal-entities";
const MARIE_SUB = "staff-marie";
const PARALLEL_GRANTS = 4;

let ctx: E2eContext;

beforeAll(async () => {
  ctx = await bootstrapE2e({ overrides: [ADMIN_VERIFIER_OVERRIDE] });
});

afterAll(async () => {
  await ctx.close();
});

beforeEach(async () => {
  await ctx.reset();
});

const admin = () => ctx.asSub("staff-e2e");
const marie = () => ctx.asSub(MARIE_SUB);

async function company(name: string, siren: string): Promise<string> {
  const response = await admin()
    .post(ENTITIES)
    .set(INTENT_KEY, freshIntent())
    .send({
      name,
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
  return jsonBody<{ id: string }>(response).id;
}

/** Marie, dans l'équipe, avec le seul droit donné. */
async function hireMarie(resource: StaffResource): Promise<string> {
  const person = await ctx.prisma.staffUser.create({
    data: {
      firstName: "Marie",
      lastName: "Blanc",
      email: "marie@lfc.test",
      role: "communication",
      status: "active",
      auth0Id: MARIE_SUB,
    },
  });
  await ctx.prisma.staffPermissionOverride.create({
    data: { staffUserId: person.id, resource, action: "write", effect: "allow" },
  });
  return person.id;
}

async function mine(): Promise<readonly FolieEventCompanyView[]> {
  return jsonBody<readonly FolieEventCompanyView[]>(await marie().get(MINE).expect(200));
}

function facts(type: string) {
  return ctx.prisma.activityEvent.findMany({ where: { type } });
}

describe("Folie Events — le mur entre sociétés", () => {
  it("ne montre rien tant que rien n'est ouvert, puis la société ouverte et elle seule", async () => {
    const arcs = await company("La Folie Douce Les Arcs", "552100554");
    await company("La Folie Douce Val d'Isère", "732829320");
    const id = await hireMarie("folie_event_programme");
    expect(await mine()).toEqual([]);

    await marie().get(`${MINE}/${arcs}/card-accounts`).expect(404);
    await admin().put(`${ACCESS}/${id}/companies/${arcs}`).expect(204);
    await marie().get(`${MINE}/${arcs}/card-accounts`).expect(200, { accounts: [] });
    expect(await mine()).toEqual([{ id: arcs, name: "La Folie Douce Les Arcs", archived: false }]);

    await admin().delete(`${ACCESS}/${id}/companies/${arcs}`).expect(204);
    expect(await mine()).toEqual([]);
  });

  it("l'administrateur lui-même ne voit aucune société sans se l'ouvrir", async () => {
    const arcs = await company("La Folie Douce Les Arcs", "552100554");
    expect(jsonBody(await admin().get(MINE).expect(200))).toEqual([]);

    await admin().put(`${ACCESS}/${E2E_STAFF_ID}/companies/${arcs}`).expect(204);
    expect(jsonBody(await admin().get(MINE).expect(200))).toHaveLength(1);
  });

  it("le droit du programme n'ouvre pas les réglages, ni l'inverse", async () => {
    const arcs = await company("La Folie Douce Les Arcs", "552100554");
    const id = await hireMarie("folie_event_programme");

    await marie().get(ACCESS).expect(403);
    await marie().put(`${ACCESS}/${id}/companies/${arcs}`).expect(403);
    await marie().delete(`${ACCESS}/${id}/companies/${arcs}`).expect(403);
    expect(await mine()).toEqual([]);
  });

  it("qui ne tient que les réglages ne lit pas les sociétés du programme", async () => {
    await hireMarie("folie_event_settings");

    await marie().get(ACCESS).expect(200);
    await marie().get(MINE).expect(403);
  });

  it("des ouvertures simultanées n'écrivent qu'un fait ; rendre un accès ranime sa ligne", async () => {
    const arcs = await company("La Folie Douce Les Arcs", "552100554");
    const id = await hireMarie("folie_event_programme");
    const path = `${ACCESS}/${id}/companies/${arcs}`;

    const statuses = await Promise.all(
      Array.from({ length: PARALLEL_GRANTS }, async () => (await admin().put(path)).status),
    );
    expect(statuses).toEqual(Array.from({ length: PARALLEL_GRANTS }, () => 204));
    expect(await facts("folie_event_company_access.granted")).toHaveLength(1);

    await admin().delete(path).expect(204);
    await admin().delete(path).expect(204);
    expect(await facts("folie_event_company_access.revoked")).toHaveLength(1);
    expect(await ctx.prisma.folieEventCompanyAccess.count()).toBe(1);

    await admin().put(path).expect(204);
    expect(await ctx.prisma.folieEventCompanyAccess.count()).toBe(1);
    expect(await mine()).toHaveLength(1);
  });

  it("une société archivée après coup reste gérée, mais ne s'ouvre plus à personne", async () => {
    const arcs = await company("La Folie Douce Les Arcs", "552100554");
    await company("La Folie Douce Val d'Isère", "732829320");
    const id = await hireMarie("folie_event_programme");
    await admin().put(`${ACCESS}/${id}/companies/${arcs}`).expect(204);

    await admin().put(`${ENTITIES}/${arcs}/archived`).send({ archived: true }).expect(204);

    expect(await mine()).toEqual([{ id: arcs, name: "La Folie Douce Les Arcs", archived: true }]);
    await admin().put(`${ACCESS}/${E2E_STAFF_ID}/companies/${arcs}`).expect(409);
  });

  it("refuse une personne ou une société inconnue (404)", async () => {
    const arcs = await company("La Folie Douce Les Arcs", "552100554");

    await admin().put(`${ACCESS}/inconnue/companies/${arcs}`).expect(404);
    await admin().put(`${ACCESS}/${E2E_STAFF_ID}/companies/inconnue`).expect(404);
  });

  it("les réglages montrent qui tient le droit sans société, et qui a une société sans le droit", async () => {
    const arcs = await company("La Folie Douce Les Arcs", "552100554");
    const id = await hireMarie("folie_event_settings");
    await admin().put(`${ACCESS}/${id}/companies/${arcs}`).expect(204);

    const view = jsonBody<FolieEventCompanyAccessView>(await admin().get(ACCESS).expect(200));

    expect(view.companies).toEqual([
      { id: arcs, name: "La Folie Douce Les Arcs", archived: false },
    ]);
    expect(view.managers).toEqual(
      expect.arrayContaining([
        { staffUserId: id, name: "Marie Blanc", holdsProgramme: false, companyIds: [arcs] },
        expect.objectContaining({
          staffUserId: E2E_STAFF_ID,
          holdsProgramme: true,
          companyIds: [],
        }),
      ]),
    );
  });
});
