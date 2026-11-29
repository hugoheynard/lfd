import type { DeliveredCorrectionPreviewView } from "@lfd/contracts";

import { BASE, CROISSANT, remittedAccountOrder } from "../delivered-correction-scene.js";
import { jsonBody } from "../e2e-harness.js";
import { routeKey, STAFF, type ScenarioSet } from "./scenario.js";

const CONTROLLER =
  "lafoliecoffee/accounting/adjustments/http/admin-delivered-correction.controller.ts";

/** Le livré corrigé (`plan-pointage-avant-facture.md`, §§ 33 et 34) : proposer. */
export const DELIVERED_CORRECTION_SCENARIOS: ScenarioSet = {
  // Proposer : le rejeu ne réécrit pas la proposition, ne rejournalise rien,
  // ne resonne pas — et rien n'est corrigé tant que personne ne valide.
  [routeKey(CONTROLLER, "propose")]: async ({ ctx }) => {
    const order = await remittedAccountOrder(ctx, 5);
    const departing = [{ sku: CROISSANT, quantity: 3 }];
    const preview = jsonBody<DeliveredCorrectionPreviewView>(
      await ctx
        .asSub(STAFF)
        .post(`${BASE}/orders/${order.id}/delivered-correction/preview`)
        .send({ departing })
        .expect(200),
    );
    if (preview.kind !== "correctable") {
      throw new RangeError(`L'aperçu du rejeu refuse : ${preview.message}`);
    }
    return {
      sub: STAFF,
      path: `${BASE}/orders/${order.id}/delivered-correction/proposal`,
      body: {
        departing,
        reasonCode: "shortfall_not_declared",
        reason: "rejeu",
        seen: preview.seen,
      },
    };
  },
};
