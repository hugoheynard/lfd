/**
 * E2E de l'**export des comptes clients** — vrai Postgres. Ce que seul le SQL
 * prouve : les regroupements comptent les bonnes commandes, à la bonne société.
 */
import { CommandBus } from "@nestjs/cqrs";

import { CancelOrderCommand } from "../src/lafoliecoffee/orders/cancellation/application/commands/cancel-order.command.js";
import { CustomerRole } from "../src/platform/database/client/client.js";
import { AdminTokenVerifier } from "../src/platform/auth/admin-token.verifier.js";
import { bootstrapE2e, E2E_STAFF_ID, type E2eContext } from "./e2e-harness.js";
import { addBillingAddress, attachTo, createCompany, createUser } from "./factories.js";
import { pickupSite, placeOrder } from "./order-factory.js";

const stubAdminVerifier = {
  verify: (): Promise<{ subject: string; scopes: string[] }> =>
    Promise.resolve({ subject: "staff-e2e", scopes: [] }),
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

/** Les cellules d'une société, par en-tête. */
async function exportedRow(raisonSociale: string): Promise<ReadonlyMap<string, string>> {
  const response = await ctx
    .http()
    .set("Authorization", "Bearer staff-e2e")
    .get("/admin/companies/export.csv")
    .expect(200);
  const [header = "", ...lines] = response.text
    .replace(/^\uFEFF/u, "")
    .trimEnd()
    .split("\r\n");
  const line = lines.find((candidate) => candidate.includes(`"${raisonSociale}"`)) ?? "";
  const cells = line.split(";").map((value) => value.replace(/^"|"$/gu, ""));
  return new Map(header.split(";").map((name, index) => [name, cells[index] ?? ""]));
}

async function seedClient(raisonSociale: string): Promise<{ companyId: string; userId: string }> {
  const owner = await createUser(ctx.prisma, { auth0Sub: `auth0|${raisonSociale}` });
  const company = await createCompany(ctx.prisma, { raisonSociale });
  await ctx.prisma.company.update({
    where: { id: company.id },
    data: { grantedTerms: ["monthly"] },
  });
  await attachTo(ctx.prisma, owner.id, company.id, CustomerRole.owner);
  return { companyId: company.id, userId: owner.id };
}

async function order(client: { companyId: string; userId: string }): Promise<string> {
  const placed = await placeOrder(ctx, {
    buyerUserId: client.userId,
    companyId: client.companyId,
    settlement: "account",
    fulfillment: { method: "pickup", pickupSiteId: await pickupSite(ctx.prisma) },
    lines: [{ sku: "VIE-001-1", quantity: 2 }],
  });
  return placed.id;
}

describe("GET /admin/companies/export.csv — ce que le client commande", () => {
  it("compte les commandes de la société seule, sans les annulées, et leur CA", async () => {
    const client = await seedClient("Client Un");
    const other = await seedClient("Client Deux");
    const kept = await order(client);
    const byStaff = await order(client);
    const cancelled = await order(client);
    await order(other);
    await ctx.prisma.order.update({
      where: { id: byStaff },
      data: { placedByStaffId: E2E_STAFF_ID },
    });
    await ctx.app
      .get(CommandBus)
      .execute(new CancelOrderCommand(cancelled, E2E_STAFF_ID, "Le client renonce."));
    await ctx.drain();
    const { _sum } = await ctx.prisma.order.aggregate({
      where: { id: { in: [kept, byStaff] } },
      _sum: { totalCents: true },
    });

    const row = await exportedRow("Client Un");

    expect(row.get("Nombre de commandes")).toBe("2");
    expect(row.get("Retraits")).toBe("2");
    expect(row.get("Livraisons")).toBe("0");
    expect(row.get("Commandes prises par l'équipe")).toBe("1");
    expect(row.get("% prises par l'équipe")).toBe("50");
    expect(row.get("CA total TTC")).toBe(
      ((_sum.totalCents ?? 0) / 100).toFixed(2).replace(".", ","),
    );
    expect((await exportedRow("Client Deux")).get("Nombre de commandes")).toBe("1");
  });

  it("dit l'horaire réglé sur l'adresse de livraison", async () => {
    const client = await seedClient("Client Livré");
    await ctx.prisma.address.create({
      data: {
        companyId: client.companyId,
        kind: "delivery",
        label: "Boutique",
        ligne1: "1 rue du Port",
        codePostal: "73000",
        ville: "Chambéry",
        pays: "France",
        isDefault: true,
        deliverySpecs: {
          note: "",
          deliveryContact: null,
          gps: null,
          windowMode: "exact",
          deadlines: { mode: "everyday", times: ["07:30"] },
          slotList: { mode: "everyday", slots: [] },
        },
      },
    });

    const row = await exportedRow("Client Livré");

    expect(row.get("Mode de livraison")).toBe("Heure fixe");
    expect(row.get("Horaires de livraison")).toBe("à 07:30");
  });

  it("juge facturable comme l'émission, et dit l'absence de mandat", async () => {
    const client = await seedClient("Client Facturé");

    const before = await exportedRow("Client Facturé");
    await addBillingAddress(ctx.prisma, client.companyId);
    const after = await exportedRow("Client Facturé");

    expect(before.get("Facturable")).toBe("Non");
    expect(before.get("Ce qui manque pour facturer")).toContain("adresse de facturation");
    expect(after.get("Ce qui manque pour facturer")).not.toContain("adresse de facturation");
    expect(after.get("Règlement")).toBe("Au compte, par prélèvement");
    expect(after.get("Mandat")).toBe("Aucun");
  });
});
