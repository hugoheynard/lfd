/**
 * E2E de la **commande interne passée depuis la boutique** — un de nos
 * restaurants commande dans son espace : le devis prédit la commande offerte
 * (total nul), et la case des CGV lui est acceptée d'office (décidé par Hugo
 * le 2026-12-04). La commande fige quand même le texte en vigueur.
 *
 * Une frontière doublée : la signature du jeton staff.
 */
import { WORKSPACE_HEADER, type ShopQuoteView } from "@lfd/contracts";

import { AdminTokenVerifier } from "../src/platform/auth/admin-token.verifier.js";
import { backorderDecor, SKU, type BackorderDecor } from "./backorder-conversion-scene.js";
import {
  bootstrapE2e,
  E2E_STAFF_SUB,
  jsonBody,
  serviceDay,
  type E2eContext,
} from "./e2e-harness.js";
import { INTENT_KEY, freshIntent } from "./intent-key.js";
import { publishSalesTerms } from "./recurring-scene.js";

/** Le jeton porteur EST le `sub`. */
const stubAdminVerifier = {
  verify: (token: string): Promise<{ subject: string; scopes: string[] }> =>
    Promise.resolve({ subject: token, scopes: [] }),
};

const LINES = [{ sku: SKU, quantity: 4 }] as const;

let ctx: E2eContext;
let decor: BackorderDecor;
let buyerSub: string;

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
  decor = await backorderDecor(ctx);
  const buyer = await ctx.prisma.user.findUniqueOrThrow({
    where: { id: decor.buyerId },
    select: { auth0Sub: true },
  });
  buyerSub = buyer.auth0Sub ?? "";
});

async function markInHouse(inHouse: boolean): Promise<void> {
  await ctx
    .asSub(E2E_STAFF_SUB)
    .put(`/admin/companies/${decor.companyId}/in-house`)
    .set(INTENT_KEY, freshIntent())
    .send({ inHouse })
    .expect(204);
}

function fulfillment() {
  return { method: "pickup" as const, pickupAddressId: decor.pickupId };
}

async function quoteTotal(): Promise<number> {
  const quote = jsonBody<ShopQuoteView>(
    await ctx
      .asSub(buyerSub)
      .post("/shop/quote/mine")
      .set(WORKSPACE_HEADER, decor.companyId)
      .send({ lines: LINES, fulfillment: fulfillment() })
      .expect(200),
  );
  return quote.totalCents;
}

function placeFromShop(expectedTotalCents: number, salesTerms: unknown = null) {
  return ctx
    .asSub(buyerSub)
    .post("/orders")
    .set(WORKSPACE_HEADER, decor.companyId)
    .send({
      idempotencyKey: freshIntent(),
      salesTerms,
      settlement: "account",
      fulfillmentMethod: "pickup",
      pickupAddressId: decor.pickupId,
      deliveryAddress: null,
      deliveryAddressId: null,
      requestedDeliveryDate: serviceDay(7),
      requestedWindow: { start: "07:00", end: "08:00" },
      note: "",
      lines: LINES,
      expectedTotalCents,
    });
}

describe("commande interne depuis la boutique", () => {
  /**
   * Régression : le devis chiffrait au tarif normal (55,99 €), la passation
   * composait une commande offerte (0,00 €), et la boutique refusait en
   * `orders.total_changed`.
   */
  it("🔴 le total du devis est celui de la commande composée : elle passe", async () => {
    await markInHouse(true);
    const total = await quoteTotal();

    const response = await placeFromShop(total);

    expect(total).toBe(0);
    expect(response.status).toBe(201);
  });

  it("🔴 sans CGV cochées, un restaurant maison passe, et la commande fige le texte en vigueur", async () => {
    await publishSalesTerms(ctx);
    await markInHouse(true);

    const response = await placeFromShop(await quoteTotal());

    expect(response.status).toBe(201);
    const { id } = jsonBody<{ id: string }>(response);
    const written = await ctx.prisma.order.findUniqueOrThrow({
      where: { id },
      select: { salesTermsKey: true, salesTermsRevision: true },
    });
    expect(written).toEqual({ salesTermsKey: "sales-terms-pro", salesTermsRevision: 1 });
  });

  it("sans CGV cochées, une société qui n'est pas maison reste refusée", async () => {
    await publishSalesTerms(ctx);

    const response = await placeFromShop(await quoteTotal());

    expect(response.status).toBe(409);
    expect((response.body as { code?: string }).code).toBe("orders.sales_terms_outdated");
  });
});
