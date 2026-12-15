/**
 * E2E de **l'argent bloqué** (demandé par Hugo le 2026-12-15) : la lecture par
 * raison, branchée sur le vrai tableau des clôtures et le vrai assemblage du
 * fichier. Les règles, elles, sont éprouvées dans `blocked-revenue.spec.ts`.
 */
import type { BlockedRevenueView } from "@lfd/backoffice-contracts";

import { jsonBody } from "./e2e-harness.js";
import {
  client,
  collectingEntity,
  ctx,
  mandated,
  orderOf,
  staff,
  useCollectionBatchScene,
} from "./collection-batch-scene.js";

useCollectionBatchScene();

const PATH = "/admin/accounting/collection-procedure/blocked-revenue";

describe("l'argent bloqué d'une entité", () => {
  it("nomme le client sans mandat, pas celui qui en a un, et n'écrit rien", async () => {
    const entity = await collectingEntity();
    const port = await client("Boulangerie du Port");
    const sans = await client("Épicerie sans mandat");
    await mandated(entity, port);
    await orderOf(port);
    await orderOf(sans);

    const view = jsonBody<BlockedRevenueView>(
      await staff().get(`${PATH}?legalEntityId=${entity}`).expect(200),
    );

    const missing = view.lines.filter((line) => line.reason === "no_mandate");
    expect(view.collectionJudged).toBe(true);
    expect(view.lines.flatMap((line) => line.clients.map((row) => row.companyId))).toContain(sans);
    expect(missing.flatMap((line) => line.clients.map((row) => row.companyId))).not.toContain(port);
    expect(view.blockedCents).toBe(view.notInvoicedCents + view.notCollectableCents);
    expect(await ctx.prisma.orderCollection.count()).toBe(0);
  });

  it("404 sur une entité inconnue", async () => {
    await staff().get(`${PATH}?legalEntityId=le_fantome`).expect(404);
  });
});
