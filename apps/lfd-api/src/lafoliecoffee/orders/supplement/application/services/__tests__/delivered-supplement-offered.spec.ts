import type { SettlementRegime } from "@lfd/contracts";

import {
  IN_HOUSE_ORDER_REASON,
  type OrderOfferReason,
} from "../../../../domain/value-objects/order-offer.js";
import { originRecord, supplementDesk } from "../../__tests__/supplement-doubles.js";

/**
 * Le complément d'une origine **offerte ou interne**
 * (`plan-commandes-a-zero-et-offertes.md`, § 2.2 et § 2.3) : le juge
 * l'admet, et le complément naît offert comme elle — sa nature, son texte, son
 * choix de prévenir —, à total nul, sans règlement voulu.
 */

const LINES = [{ sku: "CRO", quantity: 2 }] as const;

const TASTING: OrderOfferReason = {
  nature: "tasting",
  note: "Dégustation chez le client",
  notifyCustomer: false,
};

describe.each([
  ["offered", TASTING],
  ["in_house", IN_HOUSE_ORDER_REASON],
] as const satisfies readonly (readonly [SettlementRegime, OrderOfferReason])[])(
  "le complément d'une origine %s",
  (regime, offer) => {
    function harnessOf() {
      const harness = supplementDesk();
      harness.origins.answers.push(
        originRecord({ regime, offer }),
        originRecord({ regime, offer }),
      );
      return harness;
    }

    it("🔴 l'aperçu le compose offert : un total nul, les prix de l'origine", async () => {
      const harness = harnessOf();

      const preview = await harness.desk.preview("ord_origin", LINES);

      expect(preview).toMatchObject({
        kind: "possible",
        seen: { totalCents: 0, unitPrices: [{ sku: "CRO", unitPriceMillicents: 170_000 }] },
      });
    });

    it("l'aperçu dit ce que vaut le complément, que son total nul tait", async () => {
      const harness = harnessOf();

      const preview = await harness.desk.preview("ord_origin", LINES);

      // 2 × 1,70 € HT, à 5,5 %.
      expect(preview).toMatchObject({ withoutMoney: { regime, valueCents: 359 } });
    });

    it("🔴 le geste place un complément qui porte l'offre de son origine, et rien d'argent", async () => {
      const harness = harnessOf();
      const preview = await harness.desk.preview("ord_origin", LINES);
      if (preview.kind !== "possible") {
        throw new Error(`aperçu refusé : ${preview.message}`);
      }

      await harness.desk.close({
        originOrderId: "ord_origin",
        lines: LINES,
        reasonCode: "surplus_not_declared",
        reason: "Article en plus non saisi",
        staffUserId: "staff_constat",
        proposalId: "prop_1",
        seen: preview.seen,
        intent: { actorId: "proposal:prop_1", key: "proposal:prop_1" },
      });

      const placed = harness.orders.placed[0];
      expect(placed?.settlementRegime).toBe(regime);
      // 2 × 1,70 € HT, à 5,5 % : ce que le complément aurait coûté.
      expect(placed?.toPersistence()).toMatchObject({
        supply: "after_the_fact",
        intendedSettlement: null,
        totalCents: 0,
        offer: { reason: offer, value: { totalCents: 359, vatCents: 19 } },
      });
      expect(harness.events.factTypes()).toEqual(["order.supplement_recorded"]);
    });
  },
);
