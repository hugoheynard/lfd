/**
 * E2E — **ce que la boutique propose au choix de l'heure de livraison** (plan
 * `documentation/livraisons/plan-fenetres-par-zone.md`, lot Z3).
 *
 * `GET /delivery-zones/windows` est publique : un visiteur choisit son heure
 * avant de se faire connaître. Ce que seul le vrai chemin prouve : la zone est
 * celle que la passation retiendrait (le préfixe le plus long), la grille est
 * celle du jour servi, et la réponse n'entre pas dans un cache partagé — une
 * grille périmée ferait proposer une heure que la passation refuse.
 */
import type { CreatedDeliveryZoneResponse, DeliveryDayWindowsView } from "@lfd/contracts";
import { weekdayOfDate } from "@lfd/contracts";

import { ANONYMOUS_CACHE_CONTROL } from "../src/platform/security/cache-control-by-default.middleware.js";
import { ADMIN_VERIFIER_OVERRIDE } from "./delivery-rounds-scene.js";
import {
  bootstrapE2e,
  E2E_STAFF_SUB,
  jsonBody,
  serviceDay,
  type E2eContext,
} from "./e2e-harness.js";
import { INTENT_KEY, freshIntent } from "./intent-key.js";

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

const staff = (): ReturnType<E2eContext["asSub"]> => ctx.asSub(E2E_STAFF_SUB);

async function createZone(label: string, postalPrefixes: readonly string[]): Promise<string> {
  const created = await staff()
    .post("/admin/delivery-zones")
    .set(INTENT_KEY, freshIntent())
    .send({ label, postalPrefixes, fee: { mode: "amount", cents: 1_000 } })
    .expect(201);
  return jsonBody<CreatedDeliveryZoneResponse>(created).id;
}

async function dayWindows(postalCode: string, day: string): Promise<DeliveryDayWindowsView> {
  const response = await ctx
    .http()
    .get("/delivery-zones/windows")
    .query({ postalCode, day })
    .expect(200);
  return jsonBody<DeliveryDayWindowsView>(response);
}

describe("GET /delivery-zones/windows", () => {
  it("zone générée : la grille du jour servi, la règle du jour s'ajoutant à celle de tous les jours", async () => {
    const day = serviceDay();
    const zoneId = await createZone("Val d'Isère", ["73150"]);
    await staff()
      .put(`/admin/delivery-zones/${zoneId}/windows`)
      .send({
        source: "generated",
        rules: [
          { weekday: null, startTime: "06:00", endTime: "08:00", slotMinutes: 60, badge: null },
          {
            weekday: weekdayOfDate(day),
            startTime: "10:00",
            endTime: "11:00",
            slotMinutes: 30,
            badge: null,
          },
        ],
      })
      .expect(204);

    await expect(dayWindows("73150", day)).resolves.toEqual({
      zoneId,
      source: "generated",
      slots: [
        { start: "06:00", end: "07:00" },
        { start: "07:00", end: "08:00" },
        { start: "10:00", end: "10:30" },
        { start: "10:30", end: "11:00" },
      ],
      deadlines: ["06:00", "07:00", "08:00", "10:00", "10:30", "11:00"],
    });
    // Le lendemain, la règle du jour ne vaut plus.
    const next = await dayWindows("73150", serviceDay(8));
    expect(next.source === "generated" ? next.deadlines : null).toEqual([
      "06:00",
      "07:00",
      "08:00",
    ]);
  });

  it("la zone est celle de la passation : le préfixe le plus long gagne", async () => {
    await createZone("Tarentaise", ["731"]);
    const precise = await createZone("Val d'Isère", ["73150"]);

    await expect(dayWindows("73150", serviceDay())).resolves.toEqual({
      zoneId: precise,
      source: "commercial",
    });
  });

  it("hors zone : commercial sans zone", async () => {
    await expect(dayWindows("99999", serviceDay())).resolves.toEqual({
      zoneId: null,
      source: "commercial",
    });
  });

  it("refuse un jour mal formé (400) et ne s'offre à aucun cache partagé", async () => {
    await ctx
      .http()
      .get("/delivery-zones/windows")
      .query({ postalCode: "73150", day: "demain" })
      .expect(400);
    const response = await ctx
      .http()
      .get("/delivery-zones/windows")
      .query({ postalCode: "73150", day: serviceDay() })
      .expect(200);
    expect(response.headers["cache-control"]).toBe(ANONYMOUS_CACHE_CONTROL);
  });
});
