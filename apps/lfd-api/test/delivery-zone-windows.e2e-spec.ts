/**
 * E2E de la **grille de fenêtres d'une zone**
 * (`GET|PUT /admin/delivery-zones/:id/windows`, plan
 * `documentation/livraisons/plan-fenetres-par-zone.md`, lot Z1).
 *
 * Ce que seul le vrai chemin prouve : la colonne neuve vaut `commercial` par
 * défaut, la grille s'écrit et se relit, le passage en `commercial` garde les
 * règles (D3), les refus du domaine sortent avec leur statut, et les CHECK de
 * la base refusent une règle écrite hors du domaine.
 */
import type {
  AdminDeliveryZoneListView,
  CreatedDeliveryZoneResponse,
  DeliveryZoneWindowsView,
  PostalCodeWindowSourceView,
} from "@lfd/contracts";

import { AdminTokenVerifier } from "../src/platform/auth/admin-token.verifier.js";
import { bootstrapE2e, E2E_STAFF_SUB, jsonBody, type E2eContext } from "./e2e-harness.js";
import { INTENT_KEY, freshIntent } from "./intent-key.js";

const stubAdminVerifier = {
  verify: (): Promise<{ subject: string; scopes: string[] }> =>
    Promise.resolve({ subject: E2E_STAFF_SUB, scopes: [] }),
};

const MORNING = {
  weekday: "mon",
  startTime: "06:00",
  endTime: "09:00",
  slotMinutes: 60,
  badge: null,
} as const;

let ctx: E2eContext;

beforeAll(async () => {
  ctx = await bootstrapE2e({
    overrides: [{ token: AdminTokenVerifier, value: stubAdminVerifier }],
  });
});

afterAll(async () => {
  await ctx.close();
});

beforeEach(async () => {
  await ctx.reset();
});

const staff = (): ReturnType<E2eContext["asSub"]> => ctx.asSub(E2E_STAFF_SUB);

async function seedZone(): Promise<string> {
  const response = await staff()
    .post("/admin/delivery-zones")
    .set(INTENT_KEY, freshIntent())
    .send({ label: "Tarentaise", postalPrefixes: ["73150"], fee: { mode: "amount", cents: 1_500 } })
    .expect(201);
  return jsonBody<CreatedDeliveryZoneResponse>(response).id;
}

async function windows(zoneId: string): Promise<DeliveryZoneWindowsView> {
  return jsonBody<DeliveryZoneWindowsView>(
    await staff().get(`/admin/delivery-zones/${zoneId}/windows`).expect(200),
  );
}

describe("GET|PUT /admin/delivery-zones/:id/windows", () => {
  it("une zone existante est du commercial, sans règle", async () => {
    const zoneId = await seedZone();
    expect(await windows(zoneId)).toEqual({ zoneId, source: "commercial", rules: [] });
  });

  it("enregistre une grille générée, et la garde quand la zone repasse au commercial (D3)", async () => {
    const zoneId = await seedZone();
    await staff()
      .put(`/admin/delivery-zones/${zoneId}/windows`)
      .send({ source: "generated", rules: [MORNING] })
      .expect(204);
    expect(await windows(zoneId)).toEqual({ zoneId, source: "generated", rules: [MORNING] });

    await staff()
      .put(`/admin/delivery-zones/${zoneId}/windows`)
      .send({ source: "commercial", rules: [MORNING] })
      .expect(204);
    expect(await windows(zoneId)).toEqual({ zoneId, source: "commercial", rules: [MORNING] });
  });

  it("refuse un chevauchement (409) et un pas qui ne divise pas (400)", async () => {
    const zoneId = await seedZone();
    await staff()
      .put(`/admin/delivery-zones/${zoneId}/windows`)
      .send({ source: "generated", rules: [MORNING, { ...MORNING, weekday: null }] })
      .expect(409);
    await staff()
      .put(`/admin/delivery-zones/${zoneId}/windows`)
      .send({ source: "generated", rules: [{ ...MORNING, slotMinutes: 50 }] })
      .expect(400);
    expect(await windows(zoneId)).toEqual({ zoneId, source: "commercial", rules: [] });
  });

  it("refuse une zone générée sans aucune plage (409)", async () => {
    const zoneId = await seedZone();
    await staff()
      .put(`/admin/delivery-zones/${zoneId}/windows`)
      .send({ source: "generated", rules: [] })
      .expect(409);
    expect(await windows(zoneId)).toEqual({ zoneId, source: "commercial", rules: [] });
  });

  it("une zone inconnue est un 404", async () => {
    await staff().get("/admin/delivery-zones/zone_absente/windows").expect(404);
    await staff()
      .put("/admin/delivery-zones/zone_absente/windows")
      .send({ source: "generated", rules: [] })
      .expect(404);
  });

  it("la base refuse une plage que le pas ne divise pas, écrite hors du domaine", async () => {
    const zoneId = await seedZone();
    await expect(
      ctx.prisma.deliveryZoneWindowRule.create({
        data: { id: "dzwin_bad", zoneId, startTime: "06:00", endTime: "07:00", slotMinutes: 45 },
      }),
    ).rejects.toThrow(/delivery_zone_window_rules_step_divides/u);
    await expect(
      ctx.prisma.deliveryZoneWindowRule.create({
        data: { id: "dzwin_bad", zoneId, startTime: "09:00", endTime: "07:00", slotMinutes: 60 },
      }),
    ).rejects.toThrow(/delivery_zone_window_rules/u);
  });
});

describe("la source des fenêtres, lue par le back-office", () => {
  it("la liste des zones porte la source de chacune", async () => {
    const zoneId = await seedZone();
    await staff()
      .put(`/admin/delivery-zones/${zoneId}/windows`)
      .send({ source: "generated", rules: [MORNING] })
      .expect(204);

    const zones = jsonBody<AdminDeliveryZoneListView[]>(
      await staff().get("/admin/delivery-zones").expect(200),
    );
    expect(zones.map((zone) => [zone.id, zone.windowSource])).toEqual([[zoneId, "generated"]]);
  });

  it("rend la source de la zone de plusieurs codes postaux en un appel", async () => {
    const zoneId = await seedZone();
    await staff()
      .put(`/admin/delivery-zones/${zoneId}/windows`)
      .send({ source: "generated", rules: [MORNING] })
      .expect(204);

    const view = jsonBody<PostalCodeWindowSourceView[]>(
      await staff()
        .get("/admin/delivery-zones/window-sources")
        .query({ postalCodes: "73150, 99999,73150" })
        .expect(200),
    );
    expect(view).toEqual([
      { postalCode: "73150", zoneId, source: "generated" },
      { postalCode: "99999", zoneId: null, source: "commercial" },
    ]);
  });

  it("refuse un appel sans code postal (400)", async () => {
    await staff()
      .get("/admin/delivery-zones/window-sources")
      .query({ postalCodes: " , " })
      .expect(400);
  });
});
