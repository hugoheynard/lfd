/**
 * E2E du dashboard de croissance (`GET /admin/growth/stats`) — vrai Postgres.
 * Prouve que l'agrégat lit le journal + les leads, calcule les KPIs/entonnoirs, et
 * que la route est murée staff.
 */
import type { GrowthStatsView } from "@lfd/backoffice-contracts";

import { CardProviders } from "../src/payment/card/domain/ports/card-providers.js";
import { AdminTokenVerifier } from "../src/platform/auth/admin-token.verifier.js";
import { bootstrapE2e, daysAgo, jsonBody, type E2eContext } from "./e2e-harness.js";
import { attachTo, createUser } from "./factories.js";
import { cardFailed } from "./card-payments.js";
import { cardGatewayDouble, payByCard, pickupSite, placeOrder } from "./order-factory.js";
import type { InputJsonObject } from "../src/platform/database/client/internal/prismaNamespace.js";
import { INTENT_KEY, freshIntent } from "./intent-key.js";

const stubAdminVerifier = {
  verify: (): Promise<{ subject: string; scopes: string[] }> =>
    Promise.resolve({ subject: "staff-e2e", scopes: [] }),
};

let ctx: E2eContext;
let sequence = 0;

beforeAll(async () => {
  ctx = await bootstrapE2e({
    overrides: [
      { token: AdminTokenVerifier, value: stubAdminVerifier },
      { token: CardProviders, value: cardGatewayDouble("pi_croissance") },
    ],
  });
});

afterAll(async () => {
  await ctx.close();
});

beforeEach(async () => {
  await ctx.reset();
  sequence = 0;
});

function staff(): ReturnType<E2eContext["http"]> {
  return ctx.http().set("Authorization", "Bearer staff-e2e");
}

async function seed(
  type: string,
  subjectType: string,
  subjectId: string,
  occurredAt: string,
  payload: InputJsonObject = {},
): Promise<void> {
  sequence += 1;
  await ctx.prisma.activityEvent.create({
    data: {
      id: `evt_${String(sequence).padStart(6, "0")}`,
      type,
      occurredAt: new Date(occurredAt),
      subjectType,
      subjectId,
      actorType: "customer",
      traceId: "0".repeat(32),
      idempotencyKey: `${type}:${subjectId}:${sequence}`,
      payload,
    },
  });
}

/**
 * Les dates de la fixture, dites par leur INTENTION (cf. `daysAgo`) : la
 * fenêtre d'analyse glisse avec `now`, et une date en dur en sortirait le jour
 * où le calendrier la dépasse, sans qu'une ligne ait bougé.
 */
const PERSON_REGISTERED = daysAgo(10);
const PERSON_ORDER = daysAgo(5);
const PRO_ORDER = daysAgo(4);
const COMPANY_DECLARED = daysAgo(12);
const COMPANY_ACTIVATED = daysAgo(10);

describe("GET /admin/growth/stats", () => {
  it("mure la route côté staff (401 sans jeton porteur)", async () => {
    await ctx.http().get("/admin/growth/stats").expect(401);
  });

  /**
   * Régression (lot P3, 2026-10-25) : les KPIs comptaient les particuliers —
   * `hot`/`mid` en prospects, leurs commandes sans société dans « Commandes ».
   */
  it("dérive KPIs + entonnoirs du journal et des leads, sans particuliers", async () => {
    await seed("user.registered", "user", "u_perso", PERSON_REGISTERED, {});
    await seed("order.placed", "user", "u_perso", PERSON_ORDER, { totalCents: 900 });
    await seed("order.placed", "user", "u_pro", PRO_ORDER, { totalCents: 5000, companyId: "c1" });
    await seed("company.declared", "company", "c1", COMPANY_DECLARED, { via: "self" });
    await seed("company.activated", "company", "c1", COMPANY_ACTIVATED);
    await staff()
      .post("/admin/leads")
      .set(INTENT_KEY, freshIntent())
      .send({ businessName: "Traiteur" })
      .expect(201);

    const stats = jsonBody<GrowthStatsView>(await staff().get("/admin/growth/stats").expect(200));
    expect(stats.kpis).toEqual({
      prospects: 1,
      orders: 1,
      ordersTotalCents: 5000,
      companiesDeclared: 1,
      companiesActivated: 1,
      conversionRate: 1,
    });
    expect(stats.acquisition.length).toBeGreaterThan(0);
    expect(stats.activationFunnel[0]).toMatchObject({ key: "declared", count: 1 });
    expect(stats.coldFunnel[0]).toMatchObject({ key: "captured", count: 1 });
  });
});

describe("l'état du portefeuille", () => {
  const DAY_MS = 24 * 60 * 60 * 1000;

  /** Le client qui passe les commandes du test — membre de chaque société qu'il sert. */
  async function buyer(...companyIds: readonly string[]): Promise<string> {
    const user = await createUser(ctx.prisma, { auth0Sub: `auth0|buyer-${sequence}` });
    for (const companyId of companyIds) {
      await attachTo(ctx.prisma, user.id, companyId);
    }
    return user.id;
  }

  /**
   * Une commande par carte, passée il y a `daysAgo` jours par le vrai chemin
   * (`placeOrder`, plan T), puis réglée — ou refusée par la banque. Le CA se
   * dit en croissants : seul le rapport entre deux fenêtres compte.
   */
  async function order(input: {
    readonly companyId: string;
    readonly daysAgo: number;
    readonly units: number;
    readonly paymentStatus?: "paid" | "failed";
    readonly placedByUserId: string;
  }): Promise<void> {
    const placed = await placeOrder(ctx, {
      buyerUserId: input.placedByUserId,
      companyId: input.companyId,
      placedAt: new Date(Date.now() - input.daysAgo * DAY_MS),
      settlement: "card",
      fulfillment: { method: "pickup", pickupSiteId: await pickupSite(ctx.prisma) },
      lines: [{ sku: "VIE-001-1", quantity: input.units }],
    });
    if (input.paymentStatus === "failed") {
      await cardFailed(ctx, placed.paymentIntentId ?? "");
      return;
    }
    await payByCard(ctx, placed);
  }

  async function portfolio(): Promise<{
    activeCompanies: number;
    activeSubAccounts: number;
    activatedLast30d: number;
    activatedSubAccountsLast30d: number;
    failedPayments: number;
    pulse: { growing: number; flat: number; shrinking: number };
  }> {
    return jsonBody(await staff().get("/admin/growth/portfolio").expect(200));
  }

  it("compte les actifs et ceux entrés sur 30 jours", async () => {
    await ctx.prisma.company.createMany({
      data: [
        {
          reference: "C-P1",
          raisonSociale: "Ancien",
          formeJuridique: "SAS",
          siret: "11111111100011",
          contactPrenom: "A",
          contactNom: "A",
          contactEmail: "a@test.fr",
          status: "active",
          // Activée il y a un an : dans le portefeuille, hors des 30 jours.
          activatedAt: new Date(Date.now() - 365 * DAY_MS),
        },
        {
          reference: "C-P2",
          raisonSociale: "Nouveau",
          formeJuridique: "SAS",
          siret: "22222222200022",
          contactPrenom: "B",
          contactNom: "B",
          contactEmail: "b@test.fr",
          status: "active",
          activatedAt: new Date(Date.now() - 5 * DAY_MS),
        },
        {
          reference: "C-P3",
          raisonSociale: "En attente",
          formeJuridique: "SAS",
          siret: "33333333300033",
          contactPrenom: "C",
          contactNom: "C",
          contactEmail: "c@test.fr",
          status: "pending",
        },
      ],
    });

    const view = await portfolio();

    expect(view.activeCompanies).toBe(2);
    expect(view.activatedLast30d).toBe(1);
  });

  /** Régression : un sous-compte actif comptait comme un client de plus. */
  it("compte les sous-comptes à part des comptes", async () => {
    const identity = {
      formeJuridique: "SAS",
      contactPrenom: "A",
      contactNom: "A",
      contactEmail: "a@test.fr",
      status: "active" as const,
    };
    const group = await ctx.prisma.company.create({
      data: {
        ...identity,
        reference: "C-G",
        raisonSociale: "Groupe",
        siret: "77777777700077",
        activatedAt: new Date(Date.now() - 365 * DAY_MS),
      },
    });
    await ctx.prisma.company.createMany({
      data: [
        {
          ...identity,
          reference: "C-S1",
          raisonSociale: "Site récent",
          siret: "77777777700085",
          parentCompanyId: group.id,
          activatedAt: new Date(Date.now() - 5 * DAY_MS),
        },
        {
          ...identity,
          reference: "C-S2",
          raisonSociale: "Site ancien",
          siret: "77777777700093",
          parentCompanyId: group.id,
          activatedAt: new Date(Date.now() - 365 * DAY_MS),
        },
        {
          ...identity,
          reference: "C-S3",
          raisonSociale: "Site en attente",
          siret: "77777777700101",
          parentCompanyId: group.id,
          status: "pending",
        },
      ],
    });

    expect(await portfolio()).toMatchObject({
      activeCompanies: 1,
      activeSubAccounts: 2,
      activatedLast30d: 0,
      activatedSubAccountsLast30d: 1,
    });
  });

  it("classe chaque compte sur sa propre variation de CA", async () => {
    const up = await ctx.prisma.company.create({
      data: {
        reference: "C-UP",
        raisonSociale: "Monte",
        formeJuridique: "SAS",
        siret: "44444444400044",
        contactPrenom: "D",
        contactNom: "D",
        contactEmail: "d@test.fr",
        status: "active",
      },
    });
    const down = await ctx.prisma.company.create({
      data: {
        reference: "C-DOWN",
        raisonSociale: "Baisse",
        formeJuridique: "SAS",
        siret: "55555555500055",
        contactPrenom: "E",
        contactNom: "E",
        contactEmail: "e@test.fr",
        status: "active",
      },
    });

    // Fenêtre précédente (J−45) puis fenêtre courante (J−5).
    const placedByUserId = await buyer(up.id, down.id);
    await order({ companyId: up.id, daysAgo: 45, units: 5, placedByUserId });
    await order({ companyId: up.id, daysAgo: 5, units: 15, placedByUserId });
    await order({ companyId: down.id, daysAgo: 45, units: 25, placedByUserId });
    await order({ companyId: down.id, daysAgo: 5, units: 5, placedByUserId });

    const view = await portfolio();

    expect(view.pulse).toEqual({ growing: 1, flat: 0, shrinking: 1 });

    // Rattachés au même groupe, 30 pièces puis 20 : un seul client, en baisse.
    await ctx.prisma.company.update({
      where: { id: up.id },
      data: { parentCompanyId: down.id },
    });
    expect((await portfolio()).pulse).toEqual({ growing: 0, flat: 0, shrinking: 1 });
  });

  it("compte les encaissements en échec, commande par commande", async () => {
    const company = await ctx.prisma.company.create({
      data: {
        reference: "C-KO",
        raisonSociale: "Impayé",
        formeJuridique: "SAS",
        siret: "66666666600066",
        contactPrenom: "F",
        contactNom: "F",
        contactEmail: "f@test.fr",
        status: "active",
      },
    });
    // Deux échecs sur LE MÊME compte : deux relances, donc deux.
    const placedByUserId = await buyer(company.id);
    await order({
      companyId: company.id,
      daysAgo: 2,
      units: 25,
      paymentStatus: "failed",
      placedByUserId,
    });
    await order({
      companyId: company.id,
      daysAgo: 1,
      units: 35,
      paymentStatus: "failed",
      placedByUserId,
    });
    await order({ companyId: company.id, daysAgo: 1, units: 45, placedByUserId });

    const view = await portfolio();

    expect(view.failedPayments).toBe(2);

    // Une tentative abandonnée (annulée en `failed`) n'est plus une relance.
    const refused = await ctx.prisma.order.findFirstOrThrow({
      where: { companyId: company.id, paymentStatus: "failed" },
      select: { id: true },
    });
    await ctx.prisma.order.update({ where: { id: refused.id }, data: { status: "cancelled" } });
    expect((await portfolio()).failedPayments).toBe(1);
  });

  it("est murée staff", async () => {
    await ctx.http().get("/admin/growth/portfolio").expect(401);
  });
});
