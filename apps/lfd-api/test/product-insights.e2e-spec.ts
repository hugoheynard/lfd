/**
 * E2E de **l'évolution des ventes, de ce qui s'achète ensemble, des clients
 * d'un produit et de sa recherche** (`documentation/commandes/les-ventes-par-produit.md`).
 *
 * Ce que seul le vrai Postgres prouve : une commande tombe dans son pas, un
 * client qui revient se compte une fois, deux articles ne se croisent que dans
 * une même commande, la clientèle filtre tout, un produit sorti du catalogue se
 * retrouve — et le mur `b2b_growth`.
 */
import { addDays, instantToLocal, localToInstant } from "@lfd/contracts";
import type {
  ProductClientsView,
  ProductCompanionsView,
  ProductSalesTrendView,
  ProductSalesView,
  ProductSearchView,
} from "@lfd/backoffice-contracts";

import { AdminTokenVerifier } from "../src/platform/auth/admin-token.verifier.js";
import { CustomerRole } from "../src/platform/database/client/client.js";
import { Clock } from "../src/platform/time/clock.js";
import { bootstrapE2e, E2E_STAFF_SUB, jsonBody, type E2eContext } from "./e2e-harness.js";
import { attachTo, createCompany, createUser } from "./factories.js";
import { staffWith, stubAdminVerifier } from "./operations-at-commerce-scene.js";
import { pickupSite, placeOrder, type PlacedTestOrder } from "./order-factory.js";

const PRODUCTS = "/admin/growth/products";
const CROISSANT = "VIE-001-1";
const OTHER = "VIE-002-1";
const BREAD = "PAI-001-1";
/** Ni commandé, ni au catalogue. */
const UNKNOWN = "XXX-999-9";

let ctx: E2eContext;
let seq = 0;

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

function dayAgo(days: number): string {
  return addDays(instantToLocal(ctx.app.get(Clock).now()).day, -days);
}

function morningOf(days: number): Date {
  const instant = localToInstant(dayAgo(days), "08:30");
  if (instant === null) {
    throw new Error("8 h 30 existe tous les jours à Paris");
  }
  return instant;
}

async function proCompany(): Promise<{ readonly companyId: string; readonly buyerId: string }> {
  seq += 1;
  const buyer = await createUser(ctx.prisma, {
    auth0Sub: `auth0|product-insights-${String(seq)}`,
    email: `product-insights-${String(seq)}@example.test`,
  });
  const company = await createCompany(ctx.prisma, { enseigne: `Client ${String(seq)}` });
  await ctx.prisma.company.update({
    where: { id: company.id },
    data: { grantedTerms: ["monthly"], status: "active" },
  });
  await attachTo(ctx.prisma, buyer.id, company.id, CustomerRole.owner);
  return { companyId: company.id, buyerId: buyer.id };
}

async function proOrder(
  daysAgo: number,
  lines: readonly { sku: string; quantity: number }[],
  pro?: { readonly companyId: string; readonly buyerId: string },
): Promise<PlacedTestOrder> {
  const buyer = pro ?? (await proCompany());
  return placeOrder(ctx, {
    buyerUserId: buyer.buyerId,
    companyId: buyer.companyId,
    settlement: "account",
    placedAt: morningOf(daysAgo),
    fulfillment: { method: "pickup", pickupSiteId: await pickupSite(ctx.prisma) },
    lines,
  });
}

async function lineHt(orderId: string, sku: string): Promise<number> {
  const line = await ctx.prisma.orderLine.findFirstOrThrow({
    where: { orderId, sku },
    select: { lineTotalCents: true },
  });
  return line.lineTotalCents;
}

async function read<T>(path: string): Promise<T> {
  return jsonBody<T>(await ctx.asSub(E2E_STAFF_SUB).get(`${PRODUCTS}${path}`).expect(200));
}

const sum = (values: readonly number[]): number => values.reduce((acc, value) => acc + value, 0);

it("range chaque vente dans sa semaine, et une famille est la somme de ses produits", async () => {
  const now = await proOrder(0, [
    { sku: CROISSANT, quantity: 2 },
    { sku: OTHER, quantity: 1 },
  ]);
  const before = await proOrder(14, [{ sku: CROISSANT, quantity: 5 }]);

  const view = await read<ProductSalesTrendView>("/trend?grain=week");

  expect(view.spans).toHaveLength(8);
  const croissant = view.products.find((row) => row.sku === CROISSANT);
  // Quatorze jours pile : deux semaines plus tôt, quel que soit le jour.
  expect(croissant?.revenueHtCents.slice(-3)).toEqual([
    await lineHt(before.id, CROISSANT),
    0,
    await lineHt(now.id, CROISSANT),
  ]);
  expect(view.families).toHaveLength(1);
  expect(view.families[0]?.name).toBe("Viennoiseries");
  expect(sum(view.families[0]?.revenueHtCents ?? [])).toBe(
    sum(view.products.flatMap((row) => row.revenueHtCents)),
  );
});

it("compte un client qui revient une fois, et reconnaît une première vente", async () => {
  const loyal = await proCompany();
  const first = await proOrder(1, [{ sku: CROISSANT, quantity: 6 }], loyal);
  const second = await proOrder(3, [{ sku: CROISSANT, quantity: 4 }], loyal);
  await proOrder(2, [
    { sku: CROISSANT, quantity: 1 },
    { sku: BREAD, quantity: 1 },
  ]);
  // Hors des deux périodes comparées : seul « déjà vendu » peut le voir.
  await proOrder(80, [{ sku: BREAD, quantity: 1 }]);

  const { products } = await read<ProductSalesView>("?period=30");

  expect(products.find((row) => row.sku === CROISSANT)).toMatchObject({
    clients: 2,
    returningClients: 1,
    topClientHtCents: (await lineHt(first.id, CROISSANT)) + (await lineHt(second.id, CROISSANT)),
    firstSale: true,
  });
  expect(products.find((row) => row.sku === BREAD)).toMatchObject({
    clients: 1,
    returningClients: 0,
    firstSale: false,
    previous: { orders: 0 },
  });
});

it("dit ce qui s'achète avec un produit, et sa popularité sans lui", async () => {
  await proOrder(1, [
    { sku: CROISSANT, quantity: 1 },
    { sku: BREAD, quantity: 1 },
  ]);
  await proOrder(2, [{ sku: BREAD, quantity: 1 }]);
  await proOrder(3, [{ sku: OTHER, quantity: 1 }]);

  const view = await read<ProductCompanionsView>(`/${CROISSANT}/companions?period=30`);

  expect(view).toMatchObject({ sku: CROISSANT, allOrders: 3, productOrders: 1 });
  // L'article jamais croisé n'y est pas.
  expect(view.companions).toHaveLength(1);
  expect(view.companions[0]).toMatchObject({ sku: BREAD, togetherOrders: 1, orders: 2 });
});

it("la clientèle filtre le classement, l'évolution, les clients et les achats ensemble", async () => {
  await proOrder(1, [
    { sku: CROISSANT, quantity: 1 },
    { sku: BREAD, quantity: 1 },
  ]);

  expect((await read<ProductSalesView>("?period=30&clientele=pro")).products).toHaveLength(2);
  const others = await read<ProductSalesView>("?period=30&clientele=public");
  expect(others.products).toEqual([]);
  expect(others.current).toMatchObject({ linesHtCents: 0, goodsHtCents: 0 });
  expect((await read<ProductSalesTrendView>("/trend?clientele=public")).products).toEqual([]);
  const scope = "?period=30&clientele=public";
  expect((await read<ProductClientsView>(`/${CROISSANT}/clients${scope}`)).clients).toEqual([]);
  expect(await read<ProductCompanionsView>(`/${CROISSANT}/companions${scope}`)).toMatchObject({
    allOrders: 0,
    productOrders: 0,
    companions: [],
  });
});

it("retrouve un produit sans accent ni casse, et le dit retiré du catalogue", async () => {
  await ctx.prisma.catalogItem.update({
    where: { sku: CROISSANT },
    data: { name: "Croissant Pâtissier", withdrawnAt: morningOf(1) },
  });

  expect((await read<ProductSearchView>("/search?q=PATISSIER%20crois")).products).toEqual([
    { sku: CROISSANT, name: "Croissant Pâtissier", served: false },
  ]);
  expect((await read<ProductSearchView>(`/search?q=${BREAD}`)).products[0]).toMatchObject({
    sku: BREAD,
    served: true,
  });
  // Un « _ » tapé est un « _ », pas « n'importe quelle lettre ».
  expect((await read<ProductSearchView>("/search?q=cro_ssant")).products).toEqual([]);
});

it("retrouve un produit vendu que le catalogue ne connaît plus", async () => {
  const order = await proOrder(1, [{ sku: CROISSANT, quantity: 1 }]);
  await ctx.prisma.orderLine.updateMany({
    where: { orderId: order.id },
    data: { sku: "OLD-001-1", productNameSnapshot: "Brioche disparue" },
  });
  expect((await read<ProductSearchView>("/search?q=disparue")).products).toEqual([
    { sku: "OLD-001-1", name: "Brioche disparue", served: false },
  ]);
});

it("refuse un SKU inconnu en 404, une forme inconnue en 400, et se ferme à qui n'a pas b2b_growth", async () => {
  const staff = ctx.asSub(E2E_STAFF_SUB);
  await staff.get(`${PRODUCTS}/${UNKNOWN}/companions`).expect(404);
  await staff.get(`${PRODUCTS}/${CROISSANT}/companions?period=7`).expect(400);
  await staff.get(`${PRODUCTS}/trend?grain=day`).expect(400);
  await staff.get(`${PRODUCTS}?clientele=unknown`).expect(400);
  await staff.get(`${PRODUCTS}/search?q=a`).expect(400);
  const outsider = await staffWith(ctx, "sans-croissance-insights", [
    { resource: "b2b_orders", action: "read" },
  ]);
  for (const path of ["/trend", "/search?q=pain", `/${CROISSANT}/companions`]) {
    await ctx.asSub(outsider).get(`${PRODUCTS}${path}`).expect(403);
  }
});
