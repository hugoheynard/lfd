import type { AgentReadsView } from "@lfd/backoffice-contracts";

import { ADMIN_VERIFIER_OVERRIDE } from "./delivery-rounds-scene.js";
import { bootstrapE2e, E2E_STAFF_SUB, jsonBody, type E2eContext } from "./e2e-harness.js";
import { createCompany } from "./factories.js";

/**
 * E2E : une lecture par client refuse un client inconnu. Une réponse vide y
 * ferait lire « il n'a rien » là où la vérité est « il n'existe pas ».
 *
 * Les lectures viennent de l'annuaire de l'application montée : une route
 * neuve y entre sans que ce fichier change.
 */
const UNKNOWN = "01JZZZZZZZZZZZZZZZZZZZZZZZ";

/**
 * Celles qui rendent UNE valeur, et disent son absence (`null`, `false`) sans
 * distinguer le client inconnu. Une liste n'y entre pas.
 */
const SINGLE_VALUES: readonly string[] = [
  "/admin/companies/:companyId/bank-account",
  "/admin/companies/:companyId/menu",
  "/admin/companies/:companyId/sites-menu",
  "/admin/order-drafts/:companyId",
  "/admin/orders/external-order-number-policy/:companyId",
  "/admin/pricing/companies/:companyId/mercuriale/draft",
];

/** Les listes qu'un client sans rien lit vides, avec leur réponse attendue. */
const LISTS: readonly string[] = [
  "/admin/accounting/collection-returns/payers/:companyId",
  "/admin/accounting/detached-unpaid/companies/:companyId",
  "/admin/catalog/companies/:companyId",
  "/admin/companies/:companyId/alert-rules",
  "/admin/companies/:companyId/alerts",
  "/admin/companies/:companyId/in-house-recaps",
  "/admin/companies/:companyId/invoices",
  "/admin/companies/:companyId/members",
  "/admin/companies/:companyId/subscriptions",
  "/admin/order-cutoff-waivers/:companyId",
];

let ctx: E2eContext;

beforeAll(async () => {
  ctx = await bootstrapE2e({ overrides: [ADMIN_VERIFIER_OVERRIDE] });
  await ctx.reset();
});

afterAll(async () => {
  await ctx.close();
});

describe("les lectures par client", () => {
  it("aucune ne répond 200 à un client inconnu, hors les valeurs uniques nommées", async () => {
    const staff = ctx.asSub(E2E_STAFF_SUB);
    const { reads } = jsonBody<AgentReadsView>(await staff.get("/admin/agent-reads").expect(200));
    const paths = reads.map(({ path }) => path).filter((path) => path.includes(":companyId"));
    expect(paths).toEqual(expect.arrayContaining([...LISTS, ...SINGLE_VALUES]));

    const silent: string[] = [];
    for (const path of paths) {
      const { status } = await staff.get(path.replace(/:\w+/gu, UNKNOWN));
      if (status === 200) {
        silent.push(path);
      }
    }

    expect(silent.sort()).toEqual(SINGLE_VALUES);
  });

  it.each(LISTS)("%s : 404 nommé pour un inconnu, 200 pour un client sans rien", async (path) => {
    const staff = ctx.asSub(E2E_STAFF_SUB);
    const company = await createCompany(ctx.prisma);

    const refused = await staff.get(path.replace(":companyId", UNKNOWN)).expect(404);
    expect(refused.text).toContain("Rouvrir sa fiche depuis la liste des comptes");
    await staff.get(path.replace(":companyId", company.id)).expect(200);
  });
});
