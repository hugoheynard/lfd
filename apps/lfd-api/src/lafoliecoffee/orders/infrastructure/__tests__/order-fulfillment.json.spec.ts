import type { OrderFulfillment } from "@lfd/contracts";

import type { Prisma } from "../../../../platform/database/client/client.js";
import { fulfillmentOf } from "../order-fulfillment.parse.js";
import { toFulfillmentJson } from "../order-json.js";

/**
 * Le JSON `orders.fulfillment` : un avenant relit l'acheminement convenu puis
 * le réécrit tel quel. Les consignes figées à la passation doivent survivre à
 * cet aller-retour, et une commande qui ne les porte pas ne doit pas les
 * gagner en chemin.
 */
const AGREED: OrderFulfillment = {
  window: { value: { start: null, end: "06:00" }, source: "default" },
  contact: { value: null, source: "default" },
  signatureRequired: { value: true, source: "override" },
};

/** L'écriture, telle que la base la rend à la lecture suivante. */
function stored(agreed: OrderFulfillment): Prisma.JsonValue {
  return JSON.parse(JSON.stringify(toFulfillmentJson(agreed))) as Prisma.JsonValue;
}

describe("l'acheminement convenu, en JSON", () => {
  it("garde la note et la procédure de l'adresse à la relecture et à la réécriture", () => {
    const placed: OrderFulfillment = {
      ...AGREED,
      addressNote: "Sonner au 2",
      procedure: [{ title: "Portail", body: "Code 1234" }],
    };

    const reread = fulfillmentOf(stored(placed));

    expect(reread).toEqual(placed);
    expect(fulfillmentOf(stored(reread))).toEqual(placed);
  });

  it("une commande sans consignes figées se relit, et se réécrit sans les inventer", () => {
    const reread = fulfillmentOf(stored(AGREED));

    expect(reread).toEqual(AGREED);
    expect(reread).not.toHaveProperty("addressNote");
    expect(reread).not.toHaveProperty("procedure");
  });
});
