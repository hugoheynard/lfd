/**
 * E2E de la **vue payeur** du relevé de cycle (plan
 * `documentation/commandes/bon-et-pieces/plan-agregation-des-commandes.md` §1.2, avant S4).
 *
 * Ce que seul le vrai SQL prouve : les périodes `company_follows` réelles,
 * lues sur un mois passé, rangent chaque commande d'un site chez le principal
 * qu'il suivait **à la date de la commande** — et un site détaché en cours de
 * mois laisse ses commandes d'avant chez le principal.
 *
 * ⚠️ Sociétés et suivis écrits par Prisma (dette de `test/factories.ts`) ;
 * les commandes passées au compte par le vrai chemin (`placeOrder`, plan T),
 * antidatées. Ce qui est éprouvé est en AVAL — la lecture.
 * Les dates sont posées relativement au cycle que le serveur annonce, jamais
 * écrites en dur.
 */
import type { CycleStatementView } from "@lfd/backoffice-contracts";

import { AdminTokenVerifier } from "../src/platform/auth/admin-token.verifier.js";
import { CustomerRole } from "../src/platform/database/client/client.js";
import type { BillingCycle } from "../src/lafoliecoffee/accounting/domain/services/billing-cycle.js";
import { StatementMonth } from "../src/lafoliecoffee/accounting/domain/value-objects/statement-month.js";
import { bootstrapE2e, daysAgo, jsonBody, type E2eContext } from "./e2e-harness.js";
import { attachTo, createCompany, createUser, markDelivered } from "./factories.js";
import { pickupSite, placeOrder } from "./order-factory.js";

const stubAdminVerifier = {
  verify: (subject: string): Promise<{ subject: string; scopes: string[] }> =>
    Promise.resolve({ subject, scopes: [] }),
};

const BASE = "/admin/accounting/statements";
const DAY_MS = 86_400_000;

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

function staff(): ReturnType<E2eContext["asSub"]> {
  return ctx.asSub("staff-e2e");
}

let seq = 0;

async function company(
  raisonSociale: string,
  enseigne: string,
  parentId?: string,
): Promise<string> {
  const created = await createCompany(ctx.prisma, { raisonSociale, enseigne });
  // Au compte : chacune commande sous un terme mensuel, qu'elle règle elle-même
  // ou par son principal.
  await ctx.prisma.company.update({
    where: { id: created.id },
    data: { grantedTerms: ["monthly"] },
  });
  if (parentId !== undefined) {
    await ctx.prisma.company.update({
      where: { id: created.id },
      data: { parentCompanyId: parentId },
    });
  }
  return created.id;
}

async function followBilling(
  companyId: string,
  parentId: string,
  validFrom: Date,
  validTo: Date | null,
): Promise<void> {
  await ctx.prisma.companyFollow.create({
    data: { companyId, parentId, aspect: "billing", validFrom, validTo },
  });
}

/** Le détenteur de la société — semé à sa première commande, une société n'en a qu'un. */
async function ownerOf(companyId: string): Promise<string> {
  const existing = await ctx.prisma.membership.findFirst({
    where: { companyId, role: CustomerRole.owner },
    select: { userId: true },
  });
  if (existing !== null) {
    return existing.userId;
  }
  seq += 1;
  const user = await createUser(ctx.prisma, { auth0Sub: `payeur-${String(seq)}` });
  await attachTo(ctx.prisma, user.id, companyId, CustomerRole.owner);
  return user.id;
}

/**
 * Une commande au compte, passée à `placedAt` par le détenteur de la société,
 * puis remise le même instant. `units` croissants : seul l'ordre de grandeur
 * distingue les commandes, le prix est celui du catalogue.
 */
async function seedOrder(companyId: string, placedAt: Date, units: number): Promise<string> {
  const order = await placeOrder(ctx, {
    buyerUserId: await ownerOf(companyId),
    companyId,
    placedAt,
    settlement: "account",
    fulfillment: { method: "pickup", pickupSiteId: await pickupSite(ctx.prisma) },
    lines: [{ sku: "VIE-001-1", quantity: units }],
  });
  // Aucune route ne remet une commande dans le passé : la remise est posée à
  // l'instant de passation, pour que le bon tombe dans le cycle clos (plan T,
  // 2026-10-25).
  await markDelivered(ctx.prisma, order.id, placedAt);
  return order.orderNumber;
}

/**
 * Une période CLOSE : deux mois avant le mois en cours. Aucune entité n'est
 * semée, le relevé suit donc le rythme par défaut — mensuel au 1er (R5). Le
 * sélecteur (`/cycles`) ne la propose plus forcément : il s'arrête à la mise
 * en service de la facture par période ; le serveur la lit quand même.
 */
function closedCycle(): BillingCycle {
  return StatementMonth.containing(new Date(daysAgo(0)))
    .previous()
    .previous()
    .cycle();
}

async function statement(companyId: string, periodClosesAt: string): Promise<CycleStatementView> {
  return jsonBody<CycleStatementView>(
    await staff()
      .get(`${BASE}/companies/${companyId}?periodClosesAt=${periodClosesAt}`)
      .expect(200),
  );
}

interface Group {
  readonly principal: string;
  readonly arolle: string;
  readonly edelweiss: string;
  readonly club: string;
  /** ISO — la clôture de la période, son identité. */
  readonly period: string;
  readonly numbers: Readonly<Record<string, string>>;
}

/**
 * Le principal, deux sites et une entité. Arolle suit depuis avant le cycle ;
 * Edelweiss suivait aussi, et a été détaché au 15ᵉ jour du cycle ; le Club
 * est rattaché sans suivre `billing`.
 */
async function seedGroup(): Promise<Group> {
  const cycle = closedCycle();
  const start = cycle.startsAt.getTime();
  const day = (n: number): Date => new Date(start + n * DAY_MS);

  const principal = await company("SAS Alpes Chalets", "Alpes Chalets");
  const arolle = await company("SAS Alpes Chalets", "Chalet Arolle", principal);
  const edelweiss = await company("SAS Alpes Chalets", "Chalet Edelweiss");
  const club = await company("Club Med Tignes SAS", "Club Med Tignes", principal);
  await followBilling(arolle, principal, day(-30), null);
  await followBilling(edelweiss, principal, day(-30), day(15));

  return {
    principal,
    arolle,
    edelweiss,
    club,
    period: cycle.closesAt.toISOString(),
    numbers: {
      own: await seedOrder(principal, day(2), 50),
      arolle: await seedOrder(arolle, day(3), 10),
      edelweissBefore: await seedOrder(edelweiss, day(5), 15),
      edelweissAfter: await seedOrder(edelweiss, day(20), 20),
      club: await seedOrder(club, day(4), 25),
    },
  };
}

describe("le relevé d'un principal — la vue payeur", () => {
  it("groupe ses commandes puis celles de chaque site suivi à leur date, et liste l'entité à part", async () => {
    const group = await seedGroup();
    const view = await statement(group.principal, group.period);

    expect(
      view.groups.map((g) => [g.label, g.ownOrders, g.orders.map((o) => o.orderNumber)]),
    ).toEqual([
      ["Alpes Chalets", true, [group.numbers["own"]]],
      ["Chalet Arolle", false, [group.numbers["arolle"]]],
      // détaché au 15ᵉ jour : la commande du 5 reste, celle du 20 sort
      ["Chalet Edelweiss", false, [group.numbers["edelweissBefore"]]],
    ]);
    expect(view.selfPayingEntities).toEqual([{ companyId: group.club, name: "Club Med Tignes" }]);
  });

  it("totalise le relevé comme la somme des groupes, au centime", async () => {
    const group = await seedGroup();
    const { groups, totals } = await statement(group.principal, group.period);

    const sum = (pick: (t: CycleStatementView["totals"]) => number): number =>
      groups.reduce((total, g) => total + pick(g.totals), 0);
    expect(totals.orderCount).toBe(3);
    expect(totals.totalCents).toBe(sum((t) => t.totalCents));
    expect(totals.vatCents).toBe(sum((t) => t.vatCents));
    expect(totals.vatByRate).toEqual([{ rate: 5.5, amountCents: totals.vatCents }]);
  });

  it("garde le relevé d'un site à ses seules commandes, et nomme le principal sur celles qu'il a réglées", async () => {
    const group = await seedGroup();
    const view = await statement(group.edelweiss, group.period);

    expect(view.groups).toHaveLength(1);
    expect(view.groups[0]?.orders.map((o) => [o.orderNumber, o.paidBy?.name ?? null])).toEqual([
      [group.numbers["edelweissBefore"], "Alpes Chalets"],
      [group.numbers["edelweissAfter"], null],
    ]);
  });

  it("renseigne la colonne Site du CSV", async () => {
    const group = await seedGroup();
    const response = await staff()
      .get(`${BASE}/companies/${group.principal}/export.csv?periodClosesAt=${group.period}`)
      .expect(200);

    expect(response.text).toContain(`"${group.numbers["arolle"] ?? ""}";"Chalet Arolle"`);
    expect(response.text).not.toContain(`"${group.numbers["edelweissAfter"] ?? ""}"`);
  });
});
