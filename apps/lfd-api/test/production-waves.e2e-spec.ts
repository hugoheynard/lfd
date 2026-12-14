/**
 * E2E des **vagues de production** (`documentation/fournil/plan-tranches-nommees.md`,
 * S1), sur le vrai Postgres jetable.
 *
 * Ce que seule cette suite prouve : la colonne `waves` et le CHECK élargi du
 * mode acceptent le réglage, il revient trié avec son fait, un PUT sans
 * `waves` garde celles en vigueur, une saisie refusée n'écrit rien, et les
 * seuils du jour se rangent comme en mode fixe sur les heures de début, leurs
 * noms servis à côté — par les seuils du jour comme par la fiche d'atelier.
 */
import type {
  ProductionDueThresholdsView,
  ProductionSettingsView,
  ProductionWorksheetView,
} from "@lfd/backoffice-contracts";

import { CardProviders } from "../src/payment/card/domain/ports/card-providers.js";
import { AdminTokenVerifier } from "../src/platform/auth/admin-token.verifier.js";
import {
  bootstrapE2e,
  E2E_STAFF_SUB,
  jsonBody,
  serviceDay,
  type E2eContext,
} from "./e2e-harness.js";
import { attachTo, createCompany, createUser } from "./factories.js";
import { cardGatewayDouble, payByCard, pickupSite, placeOrder } from "./order-factory.js";

const SETTINGS = "/admin/production/settings";
const TRANCHES = `${SETTINGS}/tranches`;
const DAY = serviceDay();
const SKU = "VIE-001-1";
const MORNING = { label: "Matin", startsAt: "05:00" };
const LATE = { label: "Seconde fournée", startsAt: "07:00" };

const stubAdminVerifier = {
  verify: (token: string): Promise<{ subject: string; scopes: string[] }> =>
    Promise.resolve({ subject: token, scopes: [] }),
};

let ctx: E2eContext;

beforeAll(async () => {
  ctx = await bootstrapE2e({
    overrides: [
      { token: AdminTokenVerifier, value: stubAdminVerifier },
      { token: CardProviders, value: cardGatewayDouble("pi_waves") },
    ],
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

async function dueThresholds(): Promise<ProductionDueThresholdsView> {
  return jsonBody<ProductionDueThresholdsView>(
    await staff().get(`/admin/production/batch/${DAY}/due-thresholds`).expect(200),
  );
}

async function worksheet(): Promise<ProductionWorksheetView> {
  return jsonBody<ProductionWorksheetView>(
    await staff().get(`/admin/production/worksheet?date=${DAY}`).expect(200),
  );
}

/** Deux retraits réglés pour le jour : 4 pour 07:00 et 6 pour 08:00, marge 20 min. */
async function seedDay(): Promise<void> {
  const site = await pickupSite(ctx.prisma);
  const user = await createUser(ctx.prisma, { auth0Sub: "auth0|client", email: "c@col.fr" });
  const company = await createCompany(ctx.prisma, { enseigne: "Hôtel du Col" });
  await attachTo(ctx.prisma, user.id, company.id);
  for (const [start, end, quantity] of [
    ["07:00", "08:00", 4],
    ["08:00", "09:00", 6],
  ] as const) {
    const order = await placeOrder(ctx, {
      buyerUserId: user.id,
      companyId: company.id,
      settlement: "card",
      forDay: DAY,
      window: { start, end },
      fulfillment: { method: "pickup", pickupSiteId: site },
      lines: [{ sku: SKU, quantity }],
    });
    await payByCard(ctx, order);
  }
  await staff()
    .patch("/admin/delivery-availability")
    .send({ deliveryMarginMinutes: 50, pickupMarginMinutes: 20 })
    .expect(204);
}

describe("Réglages › Production › Tranches — les vagues (S1)", () => {
  it("pose les vagues triées et journalise l'avant et l'après", async () => {
    await staff()
      .put(TRANCHES)
      .send({ mode: "waves", fixedTranches: [], waves: [LATE, MORNING] })
      .expect(204);

    expect((await settings()).tranches).toEqual({
      mode: "waves",
      fixedTranches: [],
      waves: [MORNING, LATE],
    });
    const facts = await ctx.prisma.activityEvent.findMany({
      where: { type: "production_tranche_settings.updated" },
    });
    expect(facts.map((fact) => fact.payload)).toEqual([
      {
        mode: "waves",
        fixedTranches: [],
        waves: [MORNING, LATE],
        previous: { mode: "computed", fixedTranches: [], waves: [] },
      },
    ]);
  });

  it("un PUT sans vagues garde celles en vigueur", async () => {
    await staff()
      .put(TRANCHES)
      .send({ mode: "waves", fixedTranches: ["06:00"], waves: [MORNING] })
      .expect(204);
    await staff()
      .put(TRANCHES)
      .send({ mode: "fixed", fixedTranches: ["06:00"] })
      .expect(204);

    expect((await settings()).tranches).toEqual({
      mode: "fixed",
      fixedTranches: ["06:00"],
      waves: [MORNING],
    });
  });

  it("refuse le mode vagues sans vague, un nom vide ou en double, en 400 sans rien écrire", async () => {
    await staff().put(TRANCHES).send({ mode: "waves", fixedTranches: [] }).expect(400);
    await staff()
      .put(TRANCHES)
      .send({ mode: "waves", fixedTranches: [], waves: [{ label: " ", startsAt: "05:00" }] })
      .expect(400);
    const duplicate = await staff()
      .put(TRANCHES)
      .send({
        mode: "waves",
        fixedTranches: [],
        waves: [MORNING, { label: "Matin", startsAt: "09:00" }],
      })
      .expect(400);

    expect(jsonBody<{ message: string }>(duplicate).message).toContain("Matin");
    expect(await ctx.prisma.productionTrancheSettings.count()).toBe(0);
  });
});

describe("les seuils du jour rangés en vagues (S1)", () => {
  it("se rangent comme en mode fixe sur les heures de début, noms servis à côté", async () => {
    await seedDay();
    await staff()
      .put(TRANCHES)
      .send({ mode: "waves", fixedTranches: ["12:00"], waves: [LATE, MORNING] })
      .expect(204);

    const view = await dueThresholds();

    expect(view).toMatchObject({
      trancheMode: "waves",
      fixedTranches: ["05:00", "07:00"],
      trancheLabels: { "05:00": "Matin", "07:00": "Seconde fournée" },
    });
    expect(view.lines.find((line) => line.sku === SKU)?.thresholds).toEqual([
      { kind: "deadline", before: "05:00", quantity: 4, cumulative: 4 },
      { kind: "deadline", before: "07:00", quantity: 6, cumulative: 10 },
    ]);
    expect((await worksheet()).trancheLabels).toEqual({
      "05:00": "Matin",
      "07:00": "Seconde fournée",
    });
  });

  it("hors du mode vagues, aucun nom n'est servi", async () => {
    await seedDay();

    expect((await dueThresholds()).trancheLabels).toEqual({});
    expect((await worksheet()).trancheLabels).toEqual({});
  });
});
