import { ttcCentsOf } from "@lfd/money";

import type { RevisableDiscount } from "../../services/basket-discount-replay.js";
import { ceilingNetHtOf } from "../../services/basket-ceiling.js";
import { Order } from "../order.js";
import { bread, SUPPLEMENT_ORIGIN, supplementDraft } from "./supplement-origin.fixture.js";

/**
 * **La remise de plafond, dans l'agrégat** (`plan-pointage-avant-facture.md`,
 * § 36, B2) : le verdict de `priceBasket`, la dernière étape de la chaîne,
 * sans promotion, sous sa sorte (`ceiling`), et un TTC qui ne dépasse jamais
 * ce que la correction a retiré.
 */

const LABEL = { fr: "Ramené au prix de l'article remplacé", en: "Capped", it: "Limitato" };

/** Le bon d'origine a baissé de 3,00 € TTC : le remplaçant ne coûtera pas plus. */
const DROP_TTC = 300;
const CEILING = { maxNetHtCents: ceilingNetHtOf(DROP_TTC, 5.5), label: LABEL };

/** La remise habituelle du client, 10 %, rejouée sur le complément. */
const TEN_PERCENT: RevisableDiscount = {
  orderDiscountId: "od_origin",
  promotionId: "promo_habituelle",
  adjustment: { mode: "percent", bp: 1_000 },
  label: "Remise habituelle",
  servedLabel: { fr: "Remise habituelle", en: "Usual", it: "Solito" },
  coveredSkus: ["PAI-CAMPAGNE"],
  amountCents: 0,
  amountTtcCents: null,
  terms: null,
};

describe("Order.supplement avec un plafond", () => {
  it("🔴 au-dessus du plafond : une remise du dépassement, sans promotion, sous sa sorte, et un TTC au plus la baisse", () => {
    const order = Order.supplement(
      supplementDraft([bread(2)], { ceiling: CEILING }),
      SUPPLEMENT_ORIGIN,
    );

    const state = order.toPersistence();
    expect(state.subtotalCents).toBe(400);
    expect(state.discountCents).toBe(400 - CEILING.maxNetHtCents);
    expect(state.basketDiscounts).toEqual([
      expect.objectContaining({
        rank: 1,
        kind: "ceiling",
        promotionId: null,
        label: LABEL,
        amountCents: 400 - CEILING.maxNetHtCents,
        coveredLines: [0],
        vatShares: [{ rate: 5.5, htCents: 400 - CEILING.maxNetHtCents }],
      }),
    ]);
    expect(state.totalCents).toBe(ttcCentsOf(CEILING.maxNetHtCents, 5.5));
    expect(state.totalCents).toBeLessThanOrEqual(DROP_TTC);
    expect(state.deliveryFeeCents).toBe(0);
  });

  it("sous le plafond : aucune remise, le remplaçant est facturé à son prix", () => {
    const order = Order.supplement(
      supplementDraft([bread(1, 120)], { ceiling: CEILING }),
      SUPPLEMENT_ORIGIN,
    );

    const state = order.toPersistence();
    expect(state.discountCents).toBe(0);
    expect(state.basketDiscounts).toEqual([]);
    expect(state.totalCents).toBe(ttcCentsOf(120, 5.5));
  });

  it("🔴 avec la remise habituelle rejouée : elle d'abord, le plafond en dernière étape", () => {
    const order = Order.supplement(
      supplementDraft([bread(2)], {
        ceiling: CEILING,
        replayed: { lines: [], discounts: [TEN_PERCENT] },
      }),
      SUPPLEMENT_ORIGIN,
    );

    const state = order.toPersistence();
    expect(
      state.basketDiscounts.map((discount) => [discount.rank, discount.kind, discount.amountCents]),
    ).toEqual([
      [1, undefined, 40],
      [2, "ceiling", 360 - CEILING.maxNetHtCents],
    ]);
    expect(state.basketDiscounts[0]?.promotionId).toBe("promo_habituelle");
    expect(state.discountCents).toBe(400 - CEILING.maxNetHtCents);
    expect(state.totalCents).toBeLessThanOrEqual(DROP_TTC);
  });

  it("la lecture des montants dit la sorte de chaque remise, comme la persistance l'écrira", () => {
    const order = Order.supplement(
      supplementDraft([bread(2)], { ceiling: CEILING }),
      SUPPLEMENT_ORIGIN,
    );

    expect(order.amounts().discounts).toEqual([
      expect.objectContaining({ rank: 1, kind: "ceiling", promotionId: null, labelFr: LABEL.fr }),
    ]);
  });
});
