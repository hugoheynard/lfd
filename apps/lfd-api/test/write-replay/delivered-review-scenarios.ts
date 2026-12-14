import type { DeliveredReviewPreviewView } from "@lfd/contracts";

import { BASE, CROISSANT, remittedAccountOrder } from "../delivered-correction-scene.js";
import { jsonBody } from "../e2e-harness.js";
import { PAIN_AU_CHOCOLAT } from "../substitution-scene.js";
import { routeKey, STAFF, type ScenarioSet } from "./scenario.js";

const CONTROLLER = "lafoliecoffee/accounting/adjustments/http/admin-delivered-review.controller.ts";

/** « Revoir le bon remis » (`plan-revoir-le-bon-remis.md`, § 2.6) : proposer. */
export const DELIVERED_REVIEW_SCENARIOS: ScenarioSet = {
  // Proposer : le rejeu ne réécrit pas la proposition, ne rejournalise rien,
  // ne resonne pas — et rien n'est corrigé tant que personne ne valide.
  [routeKey(CONTROLLER, "propose")]: async ({ ctx }) => {
    const order = await remittedAccountOrder(ctx, 5);
    const review = {
      corrections: [{ sku: CROISSANT, delivered: 4 }],
      replacements: [
        {
          replacedSku: CROISSANT,
          replacedQuantity: 2,
          replacementSku: PAIN_AU_CHOCOLAT,
          replacementQuantity: 2,
        },
      ],
      replacementPricing: "replacement",
    };
    const preview = jsonBody<DeliveredReviewPreviewView>(
      await ctx
        .asSub(STAFF)
        .post(`${BASE}/orders/${order.id}/delivered-review/preview`)
        .send(review)
        .expect(200),
    );
    if (preview.kind !== "possible") {
      throw new RangeError(`L'aperçu du rejeu refuse : ${preview.message}`);
    }
    return {
      sub: STAFF,
      path: `${BASE}/orders/${order.id}/delivered-review/proposal`,
      body: {
        ...review,
        reasonCode: "shortfall_not_declared",
        reason: "rejeu",
        seen: preview.seen,
      },
    };
  },
};
