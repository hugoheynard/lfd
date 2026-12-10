/**
 * E2E du droit **`company_finance`** : les contrôleurs que seul l'espace
 * Finance lit n'exigent que `company_finance` ; ceux qu'un écran LFC lit aussi
 * n'exigent que `b2b_accounting`.
 *
 * Ce que seul l'e2e prouve : la valeur d'enum existe en base (le rôle qui la
 * porte se crée et se relit), et le mur des vrais contrôleurs lit la liste.
 */
import { AdminTokenVerifier } from "../src/platform/auth/admin-token.verifier.js";
import { bootstrapE2e, type E2eContext } from "./e2e-harness.js";
import { staffWith } from "./operations-at-commerce-scene.js";

/** Le jeton porteur EST le `sub` : chaque agent a sa fiche. */
const stubAdminVerifier = {
  verify: (token: string): Promise<{ subject: string; scopes: string[] }> =>
    Promise.resolve({ subject: token, scopes: [] }),
};

/** Lu par l'espace Finance seul. */
const FINANCE_ONLY = "/admin/accounting/payment-links";
/** Lu aussi par la procédure de prélèvement, un écran LFC. */
const SHARED = "/admin/accounting/legal-entities";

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

describe("company_finance — le droit de l'espace Finance", () => {
  it("ouvre une route Finance seule, et pas une route partagée avec LFC", async () => {
    const sub = await staffWith(ctx, "finance-seule", [
      { resource: "company_finance", action: "read" },
    ]);

    await ctx.asSub(sub).get(FINANCE_ONLY).expect(200);
    await ctx.asSub(sub).get(SHARED).expect(403);
  });

  it("refuse une route Finance seule à b2b_accounting:read, qui lit toujours la route partagée", async () => {
    const sub = await staffWith(ctx, "comptable-lecture", [
      { resource: "b2b_accounting", action: "read" },
    ]);

    await ctx.asSub(sub).get(FINANCE_ONLY).expect(403);
    await ctx.asSub(sub).get(SHARED).expect(200);
  });

  it("refuse une écriture Finance à qui ne fait que lire", async () => {
    const sub = await staffWith(ctx, "finance-lecture", [
      { resource: "company_finance", action: "read" },
      { resource: "b2b_accounting", action: "write" },
    ]);

    await ctx.asSub(sub).post(`${FINANCE_ONLY}/inconnu/cancel`).send({}).expect(403);
  });
});
