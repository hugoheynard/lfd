import type { InHouseOrder } from "../../ports/in-house-orders.reader.js";
import { InHouseMonth } from "../../value-objects/in-house-month.js";
import { inHouseGapsOf, inHousePointageFaults } from "../in-house-pointage.js";

/** Des jours de commande, comparés au mois seulement : jamais à l'horloge. */
const MONTH = InHouseMonth.of("2026-03");

function order(id: string, overrides: Partial<InHouseOrder> = {}): InHouseOrder {
  return {
    orderId: id,
    orderNumber: `ORD-${id}`,
    companyId: "c_resto",
    restaurantCompanyId: "c_resto",
    servedOn: "2026-03-10",
    receivedOn: "2026-03-10",
    offeredValueCents: 4_200,
    offeredVatCents: 220,
    offeredVatShares: [{ rate: 5.5, amountCents: 220 }],
    ...overrides,
  };
}

function faults(
  batch: readonly string[],
  served: readonly InHouseOrder[],
  extra: { openStops?: readonly string[]; pending?: readonly string[] } = {},
) {
  return inHousePointageFaults({
    batch,
    served,
    restaurantId: "c_resto",
    month: MONTH,
    openStops: new Set(extra.openStops ?? []),
    pending: new Set(extra.pending ?? []),
  });
}

describe("inHouseGapsOf — les écarts d'acheminement d'une interne", () => {
  it("n'en voit aucun sur une interne remise, sans arrêt ouvert ni proposition", () => {
    expect(inHouseGapsOf(order("1"), false, false)).toEqual([]);
  });

  it("dit « pas remise », l'arrêt ouvert et la proposition qui attend, dans cet ordre", () => {
    expect(inHouseGapsOf(order("1", { receivedOn: null }), true, true)).toEqual([
      "delivery_unknown",
      "open_stop",
      "proposal_pending",
    ]);
  });
});

describe("inHousePointageFaults — le lot d'un restaurant, jugé en entier", () => {
  it("laisse passer des internes remises du restaurant dans le mois", () => {
    expect(faults(["1", "2"], [order("1"), order("2")])).toEqual([]);
  });

  it("nomme une commande qui n'est pas une interne servie dans le mois", () => {
    expect(faults(["x"], [order("1")])).toEqual([
      "la commande x n'est pas une commande interne servie en 2026-03 (annulée, d'un autre mois, ou pas interne)",
    ]);
  });

  it("refuse une interne servie hors du mois, même rendue par le port", () => {
    expect(faults(["1"], [order("1", { servedOn: "2026-04-01" })])).toHaveLength(1);
  });

  it("nomme une commande d'un autre restaurant", () => {
    expect(faults(["1"], [order("1", { restaurantCompanyId: "c_autre" })])).toEqual([
      "ORD-1 (commande d'un autre restaurant)",
    ]);
  });

  it("nomme chaque commande fautive : pas remise, arrêt ouvert, proposition qui attend", () => {
    const found = faults(
      ["1", "2", "3", "4"],
      [order("1", { receivedOn: null }), order("2"), order("3"), order("4")],
      { openStops: ["2"], pending: ["3"] },
    );

    expect(found).toHaveLength(3);
    expect(found[0]).toMatch(/^ORD-1 \(aucune date de livraison/);
    expect(found[1]).toMatch(/^ORD-2 \(un arrêt de tournée est resté ouvert/);
    expect(found[2]).toMatch(/^ORD-3 \(un rattrapage proposé attend sa validation/);
  });

  it("juge le site d'un restaurant sous son payeur, pas sous la société qui a commandé", () => {
    expect(
      faults(["1"], [order("1", { companyId: "c_site", restaurantCompanyId: "c_resto" })]),
    ).toEqual([]);
  });
});
