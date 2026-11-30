import type { SubstitutionPreviewView } from "@lfd/contracts";

import { BASE, CROISSANT, remittedAccountOrder } from "../delivered-correction-scene.js";
import { jsonBody } from "../e2e-harness.js";
import { PAIN_AU_CHOCOLAT } from "../substitution-scene.js";
import { routeKey, STAFF, type ScenarioSet } from "./scenario.js";

const CONTROLLER = "lafoliecoffee/accounting/adjustments/http/admin-substitution.controller.ts";

/** Le remplacement d'un article (`le-pointage-et-les-rattrapages.md`, partie 7) : proposer. */
export const SUBSTITUTION_SCENARIOS: ScenarioSet = {
  // Proposer : le rejeu ne réécrit pas la proposition, ne rejournalise rien,
  // ne resonne pas — et rien n'est remplacé tant que personne ne valide.
  [routeKey(CONTROLLER, "propose")]: async ({ ctx }) => {
    const order = await remittedAccountOrder(ctx, 5);
    const articles = {
      lines: [
        {
          replaced: { sku: CROISSANT, quantity: 2 },
          replacement: { sku: PAIN_AU_CHOCOLAT, quantity: 2 },
        },
      ],
      pricing: "as_ordered",
    };
    const preview = jsonBody<SubstitutionPreviewView>(
      await ctx
        .asSub(STAFF)
        .post(`${BASE}/orders/${order.id}/substitution/preview`)
        .send(articles)
        .expect(200),
    );
    if (preview.kind !== "possible") {
      throw new RangeError(`L'aperçu du rejeu refuse : ${preview.message}`);
    }
    return {
      sub: STAFF,
      path: `${BASE}/orders/${order.id}/substitution/proposal`,
      body: {
        ...articles,
        reasonCode: "substitution_not_declared",
        reason: "rejeu",
        seen: preview.seen,
      },
    };
  },
};
