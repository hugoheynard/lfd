/**
 * E2E du **rangement du fournil** (Hugo, 2026-10-30) — « Afficher les
 * sous-catégories », sur le vrai Postgres jetable.
 *
 * Ce que seule cette suite prouve : la ligne absente servie en défaut
 * (`false`), le réglage aller-retour avec son auteur figé et son fait dans
 * la même transaction, la forme refusée sans rien écrire, et le réglage servi
 * avec le prévisionnel, que la matrice et le dossier de l'écran lisent.
 */
import type { CreatedIdResponse } from "@lfd/contracts";
import type { ProductionForecastView, ProductionSettingsView } from "@lfd/backoffice-contracts";

import { AdminTokenVerifier } from "../src/platform/auth/admin-token.verifier.js";
import {
  bootstrapE2e,
  E2E_STAFF_ID,
  E2E_STAFF_SUB,
  jsonBody,
  serviceDay,
  type E2eContext,
} from "./e2e-harness.js";
import { freshIntent, INTENT_KEY } from "./intent-key.js";

const SETTINGS = "/admin/production/settings";
const DISPLAY = `${SETTINGS}/display`;
const DAY = serviceDay();
/** Le contenu du dossier que personne n'a réglé. */
const DOSSIER = {
  dossierLineOrder: "quantity",
  dossierCalendar: true,
  dossierSheetOrder: "reference",
  dossierHiddenParts: [],
  dossierPublicPickupLayout: "sheets",
  dossierDeliveryProcedure: false,
};

const stubAdminVerifier = {
  verify: (token: string): Promise<{ subject: string; scopes: string[] }> =>
    Promise.resolve({ subject: token, scopes: [] }),
};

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

async function settings(): Promise<ProductionSettingsView> {
  return jsonBody<ProductionSettingsView>(await staff().get(SETTINGS).expect(200));
}

async function forecast(): Promise<ProductionForecastView> {
  return jsonBody<ProductionForecastView>(
    await staff().get(`/admin/production/forecast?from=${DAY}&to=${DAY}`).expect(200),
  );
}

describe("Réglages › Production › Rangement des fiches", () => {
  it("sans réglage : les sous-catégories ne s'affichent pas, au réglage comme au prévisionnel", async () => {
    expect((await settings()).display).toEqual({
      ...DOSSIER,
      showSubcategories: false,
      grouping: "shelf",
    });
    expect((await forecast()).showSubcategories).toBe(false);
  });

  it("affiche les sous-catégories, fige l'auteur et journalise dans la même transaction", async () => {
    await staff().put(DISPLAY).send({ showSubcategories: true }).expect(204);

    expect((await settings()).display).toEqual({
      ...DOSSIER,
      showSubcategories: true,
      grouping: "shelf",
    });
    expect((await forecast()).showSubcategories).toBe(true);
    const row = await ctx.prisma.productionDisplaySettings.findUniqueOrThrow({
      where: { key: "house" },
    });
    expect(row.updatedByStaffId).toBe(E2E_STAFF_ID);
    const facts = await ctx.prisma.activityEvent.findMany({
      where: { type: "production_display_settings.updated" },
    });
    expect(facts.map((fact) => fact.payload)).toEqual([
      {
        ...DOSSIER,
        showSubcategories: true,
        grouping: "shelf",
        previous: { ...DOSSIER, showSubcategories: false, grouping: "shelf" },
      },
    ]);
  });

  it("refuse une forme invalide en 400, sans rien écrire", async () => {
    await staff().put(DISPLAY).send({ showSubcategories: "oui" }).expect(400);

    expect(await ctx.prisma.productionDisplaySettings.count()).toBe(0);
  });

  it("refuse le mode prod tant qu'aucun produit n'a de poste, sans rien écrire", async () => {
    const response = await staff()
      .put(DISPLAY)
      .send({ showSubcategories: false, grouping: "workstation" })
      .expect(409);

    expect(jsonBody<{ code: string }>(response).code).toBe(
      "production.display_settings.no_product_placed",
    );
    expect(await ctx.prisma.productionDisplaySettings.count()).toBe(0);
  });

  it("accepte le mode prod dès qu'un produit a un poste", async () => {
    const created = await staff()
      .post("/admin/production/workstations")
      .set(INTENT_KEY, freshIntent())
      .send({ name: "Pâtisserie" })
      .expect(201);
    await staff()
      .put("/admin/production/workstations/placements")
      .set(INTENT_KEY, freshIntent())
      .send({ productSkus: ["VIE-001"], workstationId: jsonBody<CreatedIdResponse>(created).id })
      .expect(204);

    await staff()
      .put(DISPLAY)
      .send({ showSubcategories: false, grouping: "workstation" })
      .expect(204);

    expect((await settings()).display).toEqual({
      ...DOSSIER,
      showSubcategories: false,
      grouping: "workstation",
    });
  });

  it("refuse un rangement inconnu en 400", async () => {
    await staff().put(DISPLAY).send({ showSubcategories: false, grouping: "family" }).expect(400);

    expect(await ctx.prisma.productionDisplaySettings.count()).toBe(0);
  });

  it("règle le contenu du dossier, et le garde quand un autre réglage est posé", async () => {
    const content = {
      dossierLineOrder: "alphabetical",
      dossierCalendar: false,
      dossierSheetOrder: "due_time_customer",
      dossierHiddenParts: ["cover", "deliveryNotes"],
      dossierPublicPickupLayout: "table",
      dossierDeliveryProcedure: true,
    };
    await staff()
      .put(DISPLAY)
      .send({ showSubcategories: false, ...content })
      .expect(204);
    await staff().put(DISPLAY).send({ showSubcategories: true }).expect(204);

    expect((await settings()).display).toEqual({
      ...content,
      showSubcategories: true,
      grouping: "shelf",
    });
  });

  it("refuse un ordre inconnu : en 400 à la route, par la contrainte en base", async () => {
    await staff()
      .put(DISPLAY)
      .send({ showSubcategories: false, dossierLineOrder: "price" })
      .expect(400);

    await expect(
      ctx.prisma.productionDisplaySettings.create({
        data: {
          key: "house",
          dossierLineOrder: "price",
          updatedAt: new Date(),
          updatedByStaffId: E2E_STAFF_ID,
        },
      }),
    ).rejects.toThrow(/production_display_settings_dossier_line_order/u);
    await expect(
      ctx.prisma.productionDisplaySettings.create({
        data: {
          key: "house",
          dossierSheetOrder: "price",
          updatedAt: new Date(),
          updatedByStaffId: E2E_STAFF_ID,
        },
      }),
    ).rejects.toThrow(/production_display_settings_dossier_sheet_order/u);
  });

  it("refuse un format des retraits particuliers inconnu : en 400 à la route, par la contrainte en base", async () => {
    await staff()
      .put(DISPLAY)
      .send({ showSubcategories: false, dossierPublicPickupLayout: "grid" })
      .expect(400);

    await expect(
      ctx.prisma.productionDisplaySettings.create({
        data: {
          key: "house",
          dossierPublicPickupLayout: "grid",
          updatedAt: new Date(),
          updatedByStaffId: E2E_STAFF_ID,
        },
      }),
    ).rejects.toThrow(/production_display_settings_dossier_public_pickup_layout/u);
  });

  it("refuse un dossier sans aucune partie, en disant quoi faire", async () => {
    const refused = await staff()
      .put(DISPLAY)
      .send({
        showSubcategories: false,
        dossierCalendar: false,
        dossierHiddenParts: [
          "cover",
          "recap",
          "orders",
          "deliveryNotes",
          "resupplies",
          "functionSheets",
          "crates",
        ],
      })
      .expect(409);
    expect(refused.text).toContain("au moins une partie");

    await expect(
      ctx.prisma.productionDisplaySettings.create({
        data: {
          key: "house",
          dossierHiddenParts: ["calendar"],
          updatedAt: new Date(),
          updatedByStaffId: E2E_STAFF_ID,
        },
      }),
    ).rejects.toThrow(/production_display_settings_dossier_hidden_parts/u);
  });
});
