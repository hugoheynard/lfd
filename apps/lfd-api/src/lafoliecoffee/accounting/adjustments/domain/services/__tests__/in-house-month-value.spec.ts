import { InHouseOfferedValueIncoherentError } from "../../errors/in-house-pointage-errors.js";
import type { InHouseOrder } from "../../ports/in-house-orders.reader.js";
import { inHouseOrderVatByRate, inHouseValueOf } from "../in-house-month-value.js";

function interne(overrides: Partial<InHouseOrder> = {}): InHouseOrder {
  return {
    orderId: "o1",
    orderNumber: "ORD-1",
    companyId: "c_b",
    restaurantCompanyId: "c_b",
    servedOn: "2026-03-10",
    receivedOn: "2026-03-10",
    offeredValueCents: 1_055,
    offeredVatCents: 55,
    offeredVatShares: [{ rate: 5.5, amountCents: 55 }],
    ...overrides,
  };
}

describe("inHouseValueOf — le total du mois d'un restaurant", () => {
  it("somme TTC et TVA, déduit le HT au total, et ventile la TVA par taux triés", () => {
    const value = inHouseValueOf([
      interne({
        offeredValueCents: 2_533,
        offeredVatCents: 333,
        offeredVatShares: [
          { rate: 20, amountCents: 200 },
          { rate: 5.5, amountCents: 133 },
        ],
      }),
      interne(),
      interne({
        offeredValueCents: 1_101,
        offeredVatCents: 101,
        offeredVatShares: [{ rate: 10, amountCents: 101 }],
      }),
    ]);

    expect(value).toEqual({
      htCents: 4_689 - 489,
      vatByRate: [
        { rate: 5.5, vatCents: 188 },
        { rate: 10, vatCents: 101 },
        { rate: 20, vatCents: 200 },
      ],
      ttcCents: 4_689,
    });
  });

  it("aucune commande : un total à zéro", () => {
    expect(inHouseValueOf([])).toEqual({ htCents: 0, vatByRate: [], ttcCents: 0 });
  });

  it("une commande sans TVA : HT = TTC, aucun taux", () => {
    expect(
      inHouseValueOf([
        interne({ offeredValueCents: 900, offeredVatCents: 0, offeredVatShares: [] }),
      ]),
    ).toEqual({ htCents: 900, vatByRate: [], ttcCents: 900 });
  });

  it.each<[string, Partial<InHouseOrder>]>([
    ["TTC absent", { offeredValueCents: null }],
    ["TVA absente", { offeredVatCents: null }],
    ["parts absentes ou illisibles", { offeredVatShares: null }],
    ["parts qui ne font pas la TVA", { offeredVatShares: [{ rate: 5.5, amountCents: 54 }] }],
    ["TVA au-dessus du TTC", { offeredValueCents: 50 }],
    ["montant négatif", { offeredValueCents: -1 }],
    ["montant non entier", { offeredValueCents: 10.5 }],
  ])("refuse une valeur gardée incohérente : %s", (_case, overrides) => {
    expect(() => inHouseValueOf([interne(), interne(overrides)])).toThrow(
      InHouseOfferedValueIncoherentError,
    );
  });

  it("le refus nomme la commande fautive", () => {
    expect(() =>
      inHouseValueOf([interne({ orderNumber: "ORD-77", offeredVatCents: null })]),
    ).toThrow(/ORD-77/);
  });
});

describe("inHouseOrderVatByRate — la TVA d'une commande par taux", () => {
  it("regroupe un taux écrit deux fois et trie", () => {
    expect(
      inHouseOrderVatByRate(
        interne({
          offeredValueCents: 1_000,
          offeredVatCents: 90,
          offeredVatShares: [
            { rate: 20, amountCents: 40 },
            { rate: 5.5, amountCents: 30 },
            { rate: 20, amountCents: 20 },
          ],
        }),
      ),
    ).toEqual([
      { rate: 5.5, vatCents: 30 },
      { rate: 20, vatCents: 60 },
    ]);
  });

  it("refuse une commande sans valeur gardée", () => {
    expect(() => inHouseOrderVatByRate(interne({ offeredValueCents: null }))).toThrow(
      InHouseOfferedValueIncoherentError,
    );
  });
});
