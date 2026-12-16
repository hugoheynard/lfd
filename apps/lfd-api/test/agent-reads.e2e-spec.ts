import type { AgentReadsView } from "@lfd/backoffice-contracts";

import { ADMIN_VERIFIER_OVERRIDE } from "./delivery-rounds-scene.js";
import { bootstrapE2e, E2E_STAFF_SUB, jsonBody, type E2eContext } from "./e2e-harness.js";

/**
 * E2E de l'annuaire de l'agent : seule l'application montée sait quelles routes
 * existent, et si chacune de leurs formes se décrit.
 */
let ctx: E2eContext;

beforeAll(async () => {
  ctx = await bootstrapE2e({ overrides: [ADMIN_VERIFIER_OVERRIDE] });
});

afterAll(async () => {
  await ctx.close();
});

describe("GET /admin/agent-reads", () => {
  it("décrit les lectures de l'application, chaque filtre avec sa forme", async () => {
    const { reads } = jsonBody<AgentReadsView>(
      await ctx.asSub(E2E_STAFF_SUB).get("/admin/agent-reads").expect(200),
    );
    const paths = reads.map(({ path }) => path);

    expect(paths).toContain("/admin/orders");
    // Montée par `RouterModule` : le préfixe du module doit y être.
    expect(paths).toContain("/pim/catalogue/products/compliance-warnings");
    // Ouvrir le cockpit inscrit un fait par client.
    expect(paths).not.toContain("/admin/cockpit");
    expect(paths.filter((path) => /\.(csv|pdf|xml|zip)$/u.test(path))).toEqual([]);

    expect(reads.filter(({ description }) => description === "")).toEqual([]);

    const shapeless = reads.flatMap(({ path, filters }) =>
      Object.entries((filters?.["properties"] ?? {}) as Record<string, object>)
        .filter(([, shape]) => Object.keys(shape).length === 0)
        .map(([name]) => `${path}?${name}`),
    );
    expect(shapeless).toEqual([]);
  });
});
