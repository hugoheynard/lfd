import type { AgentReadsView } from "@lfd/backoffice-contracts";

import { ADMIN_VERIFIER_OVERRIDE } from "./delivery-rounds-scene.js";
import { bootstrapE2e, E2E_STAFF_SUB, jsonBody, type E2eContext } from "./e2e-harness.js";
import { createCompany } from "./factories.js";

/**
 * E2E de la règle « une lecture refuse un sujet inconnu » (`CLAUDE.md`, § 4) :
 * « il n'a rien » et « il n'existe pas » ne se disent pas pareil.
 *
 * Les lectures viennent de l'annuaire de l'application montée : une route
 * neuve y entre sans que ce fichier change.
 */
const UNKNOWN = "01JZZZZZZZZZZZZZZZZZZZZZZZ";

/**
 * 🔴 La dette : ces lectures répondent 200 à un sujet inconnu. La liste se
 * vide, elle ne s'allonge pas ; une lecture corrigée en sort, sinon le test
 * échoue.
 */
const DEBT: readonly string[] = [
  "/admin/accounting/adjustments/orders/:orderId/delivered-correction/draft",
  "/admin/accounting/adjustments/orders/:orderId/delivered-review/draft",
  "/admin/accounting/adjustments/orders/:orderId/substitution/draft",
  "/admin/accounting/adjustments/orders/:orderId/supplement/draft",
  "/admin/accounting/collection-returns/batches/:batchId",
  "/admin/accounting/orders/:orderId/invoices",
  "/admin/bakehouse-resupplies/sites/:siteId/names",
  "/admin/orders/:id/delivery-proof",
  "/admin/orders/shelf-stock/:siteId",
  "/admin/pricing/mercuriales/accepting-promotion/:promotionId",
  "/admin/pricing/sale-references/:sku/decisions",
  "/admin/resupply-templates/sites/:siteId",
  "/admin/site-resupplies/sites/:siteId",
  "/admin/site-stock-alerts/sites/:siteId",
  "/admin/vitrine/subscribers/:id/deliveries",
  "/folie-shop/admin/stock-value/items/:sku",
  "/folie-shop/admin/stock/items/:sku",
  "/pim/catalogue/products/:id",
  "/pim/catalogue/products/:id/option-groups",
  "/pim/products/:id/ingredient-allergens",
  "/pim/products/:id/ingredients",
];

/** Les lectures par client qui rendent une réponse vide à un client sans rien. */
const BY_CLIENT: readonly string[] = [
  "/admin/accounting/collection-returns/payers/:companyId",
  "/admin/accounting/detached-unpaid/companies/:companyId",
  "/admin/catalog/companies/:companyId",
  "/admin/companies/:companyId/alert-rules",
  "/admin/companies/:companyId/alerts",
  "/admin/companies/:companyId/bank-account",
  "/admin/companies/:companyId/in-house-recaps",
  "/admin/companies/:companyId/invoices",
  "/admin/companies/:companyId/members",
  "/admin/companies/:companyId/menu",
  "/admin/companies/:companyId/sites-menu",
  "/admin/companies/:companyId/subscriptions",
  "/admin/order-cutoff-waivers/:companyId",
  "/admin/order-drafts/:companyId",
  "/admin/orders/external-order-number-policy/:companyId",
  "/admin/pricing/companies/:companyId/mercuriale/draft",
];

let ctx: E2eContext;

beforeAll(async () => {
  ctx = await bootstrapE2e({ overrides: [ADMIN_VERIFIER_OVERRIDE] });
  await ctx.reset();
});

afterAll(async () => {
  await ctx.close();
});

describe("les lectures qui désignent un sujet par son identifiant", () => {
  it("aucune ne répond 200 à un sujet inconnu, hors la dette", async () => {
    const staff = ctx.asSub(E2E_STAFF_SUB);
    const { reads } = jsonBody<AgentReadsView>(await staff.get("/admin/agent-reads").expect(200));
    const paths = reads.map(({ path }) => path).filter((path) => path.includes(":"));
    expect(paths).toEqual(expect.arrayContaining([...BY_CLIENT]));

    const silent: string[] = [];
    for (const path of paths) {
      const { status } = await staff.get(path.replace(/:\w+/gu, UNKNOWN));
      if (status === 200) {
        silent.push(path);
      }
    }

    expect(silent.sort()).toEqual(DEBT);
  });

  it.each(BY_CLIENT)("%s : 404 nommé, et 200 pour un client sans rien", async (path) => {
    const staff = ctx.asSub(E2E_STAFF_SUB);
    const company = await createCompany(ctx.prisma);

    const refused = await staff.get(path.replace(":companyId", UNKNOWN)).expect(404);
    expect(refused.text).toContain("Rouvrir sa fiche depuis la liste des comptes");
    await staff.get(path.replace(":companyId", company.id)).expect(200);
  });
});
