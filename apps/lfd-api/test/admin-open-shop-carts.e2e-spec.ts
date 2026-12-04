/**
 * E2E des **paniers pros en cours** (`GET /admin/shop-carts`).
 *
 * Ce que seul le vrai SQL prouve : que le filtre posé sur le `jsonb` et sur la
 * société vide tient — un panier perso et un panier vidé ne sortent pas —,
 * que la société et la personne sont nommées depuis le commerce sans que le
 * commerce lise la table du panier, et que la liste reste murée au droit de
 * lecture des commandes ; et que « Supprimer » vide le panier pro sans le
 * détruire, sous le droit d'écriture des commandes.
 *
 * Paniers posés par la vraie route du client : une donnée que la boutique ne
 * pourrait pas écrire ne prouverait rien. Frontière doublée : la signature des
 * jetons staff et client.
 */
import {
  PERSONAL_WORKSPACE,
  WORKSPACE_HEADER,
  type AdminOpenShopCartView,
  type ShopCartPayload,
  type ShopCartResponse,
} from "@lfd/contracts";

import { AdminTokenVerifier } from "../src/platform/auth/admin-token.verifier.js";
import { bootstrapE2e, jsonBody, type E2eContext } from "./e2e-harness.js";
import { attachTo, createCompany, createUser } from "./factories.js";

const stubAdminVerifier = {
  verify: (token: string): Promise<{ subject: string; scopes: string[] }> =>
    Promise.resolve({ subject: token, scopes: [] }),
};

const CLIENT = "client-paniers-pros";
const CROISSANTS: ShopCartPayload = { lines: [{ sku: "VIE-001-1", quantity: 12 }] };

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

/** Une cliente rattachée à une société, qui compose dans l'espace voulu. */
async function seedClient(): Promise<{ companyId: string; reference: string }> {
  const user = await createUser(ctx.prisma, {
    auth0Sub: CLIENT,
    firstName: "Léa",
    lastName: "Martin",
  });
  const company = await createCompany(ctx.prisma, {
    raisonSociale: "Café des Halles SAS",
    enseigne: "Café des Halles",
  });
  await attachTo(ctx.prisma, user.id, company.id);
  return { companyId: company.id, reference: company.reference };
}

async function putCart(space: string, payload: ShopCartPayload): Promise<void> {
  await ctx.asSub(CLIENT).put("/shop/cart").set(WORKSPACE_HEADER, space).send(payload).expect(200);
}

/** Une personne du staff à qui l'on n'accorde que le colisage. */
async function seedPackingOnlyStaff(): Promise<string> {
  await ctx
    .asSub("staff-e2e")
    .post("/admin/staff-roles")
    .send({
      key: "colisage-seul",
      label: "colisage-seul",
      grants: [{ resource: "production_packing", action: "write" }],
    })
    .expect(201);
  await ctx.prisma.staffUser.create({
    data: {
      firstName: "Test",
      lastName: "Colisage",
      email: "colisage-seul@lfc.test",
      role: null,
      roleKey: "colisage-seul",
      status: "active",
      auth0Id: "staff-colisage-seul",
    },
  });
  return "staff-colisage-seul";
}

async function list(): Promise<readonly AdminOpenShopCartView[]> {
  return jsonBody<readonly AdminOpenShopCartView[]>(
    await ctx.asSub("staff-e2e").get("/admin/shop-carts").expect(200),
  );
}

describe("GET /admin/shop-carts", () => {
  it("montre le panier qu'un pro compose pour sa société, nommé", async () => {
    const { companyId, reference } = await seedClient();
    await putCart(companyId, CROISSANTS);

    const carts = await list();

    expect(carts).toHaveLength(1);
    expect(carts[0]).toMatchObject({
      companyId,
      companyName: "Café des Halles",
      companyReference: reference,
      personName: "Léa Martin",
      lineCount: 1,
      lines: [{ sku: "VIE-001-1", quantity: 12 }],
    });
    expect(Number.isNaN(Date.parse(carts[0]?.savedAt ?? ""))).toBe(false);
  });

  it("ne montre pas le panier perso d'un client", async () => {
    await seedClient();
    await putCart(PERSONAL_WORKSPACE, CROISSANTS);

    expect(await list()).toEqual([]);
  });

  it("ne montre pas un panier de société vidé", async () => {
    const { companyId } = await seedClient();
    await putCart(companyId, CROISSANTS);
    await putCart(companyId, { lines: [] });

    expect(await list()).toEqual([]);
  });

  it("refuse la liste à un membre du staff sans droit de lecture des commandes", async () => {
    const sub = await seedPackingOnlyStaff();

    await ctx.asSub(sub).get("/admin/shop-carts").expect(403);
  });
});

describe("DELETE /admin/shop-carts/:cartId", () => {
  it("vide le panier pro : il sort de la liste et le client retrouve un panier vide", async () => {
    const { companyId } = await seedClient();
    await putCart(companyId, CROISSANTS);
    const [cart] = await list();

    await ctx
      .asSub("staff-e2e")
      .delete(`/admin/shop-carts/${cart?.cartId ?? ""}`)
      .expect(204);

    expect(await list()).toEqual([]);
    const reread = jsonBody<ShopCartResponse>(
      await ctx.asSub(CLIENT).get("/shop/cart").set(WORKSPACE_HEADER, companyId).expect(200),
    );
    expect(reread.cart?.lines).toEqual([]);
  });

  it("rend 404 pour un panier inconnu", async () => {
    await ctx.asSub("staff-e2e").delete("/admin/shop-carts/panier-inconnu").expect(404);
  });

  it("refuse de vider un panier à un membre du staff sans droit d'écriture des commandes", async () => {
    const { companyId } = await seedClient();
    await putCart(companyId, CROISSANTS);
    const [cart] = await list();
    const sub = await seedPackingOnlyStaff();

    await ctx
      .asSub(sub)
      .delete(`/admin/shop-carts/${cart?.cartId ?? ""}`)
      .expect(403);
    expect(await list()).toHaveLength(1);
  });
});
