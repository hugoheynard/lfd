/**
 * E2E du **fil des rattrapages sur la fiche de commande**
 * (`documentation/comptabilite/facturation/le-pointage-et-les-rattrapages.md`,
 * « Tous les rattrapages sur la fiche de commande »).
 *
 * Ce que seul le vrai serveur prouve : les trois tables de la comptabilité
 * (registre, propositions, brouillons) et les corrections des bons de
 * livraison, lues par leurs propriétaires, composent la fiche — une
 * proposition refusée avec sa note, une correction validée qui dit ce
 * qu'elle a changé et ne paraît qu'une fois, un brouillon ouvert.
 *
 * Doublée : la signature du jeton (le jeton EST le `sub`).
 */
import type { AdminOrderView } from "@lfd/contracts";

import { savedDraft } from "./adjustment-draft-scene.js";
import {
  BASE,
  CROISSANT,
  approve,
  propose,
  remittedAccountOrder,
  team,
} from "./delivered-correction-scene.js";
import { ADMIN_VERIFIER_OVERRIDE } from "./delivery-rounds-scene.js";
import { bootstrapE2e, E2E_STAFF_SUB, jsonBody, type E2eContext } from "./e2e-harness.js";
import { freshIntent, INTENT_KEY } from "./intent-key.js";

let ctx: E2eContext;

beforeAll(async () => {
  ctx = await bootstrapE2e({ overrides: [ADMIN_VERIFIER_OVERRIDE] });
});

afterAll(async () => {
  await ctx.close();
});

beforeEach(async () => {
  await ctx.reset();
});

async function adminViewOf(orderId: string): Promise<AdminOrderView> {
  return jsonBody<AdminOrderView>(
    await ctx.asSub(E2E_STAFF_SUB).get(`/admin/orders/${orderId}`).expect(200),
  );
}

describe("la fiche de commande dit tous ses rattrapages", () => {
  it("🔴 un livré corrigé de 5 à 3 : ses articles, et le fil refus → validée → brouillon, sans doublon", async () => {
    const { author, approver } = await team(ctx);
    const order = await remittedAccountOrder(ctx, 5);

    const refused = await propose(author.agent, order.id, 4);
    await approver.agent
      .post(`${BASE}/proposals/${refused.proposalId}/rejection`)
      .set(INTENT_KEY, freshIntent())
      .send({ note: "pas le bon compte" })
      .expect(204);
    const accepted = await propose(author.agent, order.id, 3);
    await approve(ctx, approver.agent, accepted.proposalId);
    await savedDraft(author.agent, "delivered-correction", order.id, 0, {
      changes: [{ sku: CROISSANT, quantity: 2 }],
    });

    const view = await adminViewOf(order.id);

    expect(view.adjustments).toMatchObject({
      role: "origin",
      corrections: [
        {
          current: true,
          articles: [
            {
              sku: CROISSANT,
              productName: expect.any(String) as string,
              saleUnit: "piece",
              ordered: 5,
              delivered: 3,
            },
          ],
        },
      ],
    });
    expect(
      view.adjustmentTrail?.map(({ kind, state, refusal, reason }) => ({
        kind,
        state,
        refusal,
        reason,
      })),
    ).toEqual([
      {
        kind: "delivered_correction",
        state: "rejected",
        refusal: "pas le bon compte",
        reason: "Manque non déclaré au départ — deux écrasés au fond du sac",
      },
      {
        kind: "delivered_correction",
        state: "done",
        refusal: null,
        reason: "Manque non déclaré au départ — deux écrasés au fond du sac",
      },
      { kind: "delivered_correction", state: "draft", refusal: null, reason: null },
    ]);
    // La validation a bien écrit sa trace au registre : le fil ne la compte pas deux fois.
    expect(await ctx.prisma.accountingAdjustment.count({ where: { orderId: order.id } })).toBe(1);
  });

  it("une commande sans rattrapage sert un fil vide", async () => {
    const order = await remittedAccountOrder(ctx, 2);

    const view = await adminViewOf(order.id);

    expect(view.adjustmentTrail).toEqual([]);
    expect(view.adjustments).toBeNull();
  });
});
