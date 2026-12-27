/**
 * E2E de **à qui l'équipe porte la commande d'un site** : les personnes du
 * compte principal y ont leur place (`entrer-dans-ses-sites.md`).
 *
 * Ce que seul l'e2e prouve : la liste servie à la saisie et la garde de la
 * passation disent la même chose, sur les vraies requêtes.
 */
import type { CounterCustomerView } from "@lfd/backoffice-contracts";
import type { AdminPlacedOrderResponse, CompanyMemberView } from "@lfd/contracts";

import { AdminTokenVerifier } from "../src/platform/auth/admin-token.verifier.js";
import {
  CompanyStatus,
  CustomerRole,
  DeferredTerm,
} from "../src/platform/database/client/client.js";
import { bootstrapE2e, jsonBody, serviceDay, type E2eContext } from "./e2e-harness.js";
import { createCompany, createUser } from "./factories.js";
import { INTENT_KEY, freshIntent } from "./intent-key.js";

const STAFF = "staff-e2e";

let ctx: E2eContext;

beforeAll(async () => {
  ctx = await bootstrapE2e({
    overrides: [
      {
        token: AdminTokenVerifier,
        value: { verify: () => Promise.resolve({ subject: STAFF, scopes: [] }) },
      },
    ],
  });
});

afterAll(async () => {
  await ctx.close();
});

beforeEach(async () => {
  await ctx.reset();
});

/** Une personne rattachée à une société ; `accepted: false` : invitée seulement. */
async function person(
  name: string,
  companyId: string,
  role: CustomerRole,
  accepted = true,
): Promise<string> {
  const user = await createUser(ctx.prisma, {
    auth0Sub: `auth0|${name}`,
    email: `${name}@example.test`,
    firstName: name,
    lastName: "Test",
  });
  await ctx.prisma.membership.create({
    data: { userId: user.id, companyId, role, acceptedAt: accepted ? new Date() : null },
  });
  return user.id;
}

interface Group {
  readonly principal: string;
  readonly site: string;
  readonly sibling: string;
  readonly boss: string;
}

/** Le cas d'origine : une détentrice au principal, un site sans personne à lui. */
async function group(): Promise<Group> {
  const principal = (await createCompany(ctx.prisma, { enseigne: "Le Groupe" })).id;
  const site = (await createCompany(ctx.prisma, { enseigne: "Le Chalet" })).id;
  const sibling = (await createCompany(ctx.prisma, { enseigne: "Le Voisin" })).id;
  await ctx.prisma.company.updateMany({
    where: { id: { in: [principal, site, sibling] } },
    data: { status: CompanyStatus.active, grantedTerms: [DeferredTerm.monthly] },
  });
  await ctx.prisma.company.updateMany({
    where: { id: { in: [site, sibling] } },
    data: { parentCompanyId: principal },
  });
  return { principal, site, sibling, boss: await person("patronne", principal, "owner") };
}

const staff = () => ctx.asSub(STAFF);

async function members(companyId: string): Promise<readonly CompanyMemberView[]> {
  return jsonBody<readonly CompanyMemberView[]>(
    await staff().get(`/admin/companies/${companyId}/members`).expect(200),
  );
}

async function counterBuyers(companyId: string): Promise<CounterCustomerView["buyers"]> {
  return jsonBody<CounterCustomerView>(
    await staff().get(`/admin/counter/customers/${companyId}`).expect(200),
  ).buyers;
}

async function place(companyId: string, buyerUserId: string) {
  const pickup = await ctx.prisma.site.create({
    data: {
      label: "Labo",
      ligne1: "1 rue du Four",
      codePostal: "73150",
      ville: "Val d'Isère",
      pays: "France",
      isDefault: true,
    },
    select: { id: true },
  });
  return staff()
    .post("/admin/orders")
    .set(INTENT_KEY, freshIntent())
    .send({
      companyId,
      buyerUserId,
      settlement: "account",
      requestedDeliveryDate: serviceDay(),
      fulfillmentMethod: "pickup",
      pickupAddressId: pickup.id,
      requestedWindow: { start: "07:00", end: "08:00" },
      lines: [{ sku: "VIE-001-1", quantity: 12 }],
    });
}

describe("à qui l'équipe porte la commande d'un site", () => {
  /**
   * Régression : la détentrice du principal n'était pas proposée sur ses
   * sites, et la saisie se bloquait alors que la passation l'acceptait.
   */
  it("propose la détentrice du principal, et la commande passe à son nom", async () => {
    const g = await group();

    expect(await members(g.site)).toEqual([
      expect.objectContaining({
        userId: g.boss,
        role: "admin",
        via: { companyId: g.principal, name: "Le Groupe" },
      }),
    ]);
    expect(await counterBuyers(g.site)).toEqual([
      expect.objectContaining({
        userId: g.boss,
        via: { companyId: g.principal, name: "Le Groupe" },
      }),
    ]);

    const placed = await place(g.site, g.boss);
    expect(placed.status).toBe(201);
    const order = await ctx.prisma.order.findUniqueOrThrow({
      where: { id: jsonBody<AdminPlacedOrderResponse>(placed).id },
    });
    expect(order).toMatchObject({ companyId: g.site, placedByUserId: g.boss });
  });

  it("ne remonte ni ne passe d'un site à l'autre", async () => {
    const g = await group();
    const siteOnly = await person("gerant", g.site, "owner");

    expect((await members(g.principal)).map((m) => m.userId)).toEqual([g.boss]);
    expect((await members(g.sibling)).map((m) => m.userId)).toEqual([g.boss]);
    expect((await members(g.site)).map((m) => m.userId)).toEqual([siteOnly, g.boss]);
  });

  it("ne propose ni invitée non acceptée, ni compte désactivé du principal", async () => {
    const g = await group();
    await person("invitee", g.principal, "orders", false);
    const gone = await person("partie", g.principal, "orders");
    await ctx.prisma.user.update({ where: { id: gone }, data: { status: "disabled" } });

    expect((await members(g.site)).map((m) => m.userId)).toEqual([g.boss]);
  });

  it("se tait quand le principal est suspendu, comme la passation", async () => {
    const g = await group();
    await ctx.prisma.company.update({
      where: { id: g.principal },
      data: { status: CompanyStatus.suspended },
    });

    expect(await members(g.site)).toEqual([]);
    expect((await place(g.site, g.boss)).status).toBeGreaterThanOrEqual(400);
  });
});
