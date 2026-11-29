import type { DeliveredSupplementPreviewView } from "@lfd/contracts";

import { BASE, CROISSANT, remittedAccountOrder } from "../delivered-correction-scene.js";
import { jsonBody } from "../e2e-harness.js";
import { routeKey, STAFF, type ScenarioSet } from "./scenario.js";

const CONTROLLER =
  "lafoliecoffee/accounting/adjustments/http/admin-delivered-supplement.controller.ts";

/** Le complément constaté après coup (`plan-pointage-avant-facture.md`, §§ 35 et 36) : proposer. */
export const DELIVERED_SUPPLEMENT_SCENARIOS: ScenarioSet = {
  // Proposer : le rejeu ne réécrit pas la proposition, ne rejournalise rien,
  // ne resonne pas — et aucun complément n'existe tant que personne ne valide.
  [routeKey(CONTROLLER, "propose")]: async ({ ctx }) => {
    const order = await remittedAccountOrder(ctx, 5);
    const lines = [{ sku: CROISSANT, quantity: 2 }];
    const preview = jsonBody<DeliveredSupplementPreviewView>(
      await ctx
        .asSub(STAFF)
        .post(`${BASE}/orders/${order.id}/supplement/preview`)
        .send({ lines })
        .expect(200),
    );
    if (preview.kind !== "possible") {
      throw new RangeError(`L'aperçu du rejeu refuse : ${preview.message}`);
    }
    return {
      sub: STAFF,
      path: `${BASE}/orders/${order.id}/supplement/proposal`,
      body: { lines, reasonCode: "surplus_not_declared", reason: "rejeu", seen: preview.seen },
    };
  },
};
