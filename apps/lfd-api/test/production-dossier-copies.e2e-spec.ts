/**
 * E2E des **exemplaires du dossier du jour** (Réglages › Production), sur le
 * vrai Postgres jetable.
 *
 * Ce que seule cette suite prouve : la ligne absente servie en défaut (un
 * exemplaire partout, deux BL), le réglage aller-retour avec son auteur figé
 * et son fait dans la même transaction, les CHECK de la table, et le refus
 * d'une saisie hors de 1 à 5 sans rien écrire.
 */
import type { ProductionSettingsView } from "@lfd/backoffice-contracts";

import { AdminTokenVerifier } from "../src/platform/auth/admin-token.verifier.js";
import {
  bootstrapE2e,
  E2E_STAFF_ID,
  E2E_STAFF_SUB,
  jsonBody,
  type E2eContext,
} from "./e2e-harness.js";

const SETTINGS = "/admin/production/settings";
const COPIES = `${SETTINGS}/dossier-copies`;

const DEFAULTS = {
  cover: 1,
  recap: 1,
  calendar: 1,
  orders: 1,
  deliveryNotes: 2,
  resupplies: 1,
  functionSheets: 1,
  crates: 1,
  pickupTable: 1,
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

describe("les exemplaires du dossier", () => {
  it("sans réglage : un exemplaire partout, deux BL", async () => {
    expect((await settings()).dossierCopies).toEqual(DEFAULTS);
  });

  it("pose les nombres, fige l'auteur et journalise dans la même transaction", async () => {
    await staff()
      .put(COPIES)
      .send({ ...DEFAULTS, deliveryNotes: 3, orders: 2 })
      .expect(204);

    expect((await settings()).dossierCopies).toEqual({ ...DEFAULTS, deliveryNotes: 3, orders: 2 });
    const row = await ctx.prisma.productionDossierCopySettings.findUniqueOrThrow({
      where: { key: "house" },
    });
    expect(row.updatedByStaffId).toBe(E2E_STAFF_ID);
    const facts = await ctx.prisma.activityEvent.findMany({
      where: { type: "production_dossier_copy_settings.updated" },
    });
    expect(facts.map((fact) => fact.payload)).toEqual([
      { ...DEFAULTS, deliveryNotes: 3, orders: 2, previous: DEFAULTS },
    ]);
  });

  it("reposer les mêmes nombres ne journalise rien de plus", async () => {
    const three = { ...DEFAULTS, deliveryNotes: 3 };
    await staff().put(COPIES).send(three).expect(204);
    await staff().put(COPIES).send(three).expect(204);

    expect(
      await ctx.prisma.activityEvent.count({
        where: { type: "production_dossier_copy_settings.updated" },
      }),
    ).toBe(1);
  });

  it("refuse en 400 un nombre hors de 1 à 5, une partie manquante ou inconnue, sans rien écrire", async () => {
    for (const body of [
      { ...DEFAULTS, deliveryNotes: 0 },
      { ...DEFAULTS, orders: 6 },
      { ...DEFAULTS, cover: 1.5 },
      { cover: 1 },
      { ...DEFAULTS, menu: 2 },
    ]) {
      await staff().put(COPIES).send(body).expect(400);
    }

    expect(await ctx.prisma.productionDossierCopySettings.count()).toBe(0);
  });

  it("la base refuse d'elle-même un nombre hors de 1 à 5", async () => {
    await expect(
      ctx.prisma.productionDossierCopySettings.create({
        data: {
          key: "house",
          ...DEFAULTS,
          deliveryNotes: 9,
          updatedAt: new Date(),
          updatedByStaffId: E2E_STAFF_ID,
        },
      }),
    ).rejects.toThrow(/production_dossier_copy_settings_delivery_notes/u);
  });

  it("règle le tableau des retraits particuliers ; un écran qui ne l'envoie pas garde son nombre", async () => {
    await staff()
      .put(COPIES)
      .send({ ...DEFAULTS, pickupTable: 2 })
      .expect(204);
    const { pickupTable: _absent, ...withoutTable } = DEFAULTS;
    await staff()
      .put(COPIES)
      .send({ ...withoutTable, orders: 2 })
      .expect(204);

    expect((await settings()).dossierCopies).toEqual({ ...DEFAULTS, orders: 2, pickupTable: 2 });
    await expect(
      ctx.prisma.productionDossierCopySettings.update({
        where: { key: "house" },
        data: { pickupTable: 9 },
      }),
    ).rejects.toThrow(/production_dossier_copy_settings_pickup_table/u);
  });
});
