import { outsideSettlementOf } from "../outside-settlement.view.js";

const row = {
  id: "ord_1",
  settlementVenue: null,
  thirdPartyAppName: null,
  thirdPartyOrderReference: null,
} as const;

describe("outsideSettlementOf — le règlement hors système, dans la forme du contrat", () => {
  it("ne dit rien d'une commande réglée chez nous ou au compte", () => {
    expect(outsideSettlementOf(row)).toBeNull();
  });

  it("à la caisse au retrait, ou déjà réglée en boutique : le mode seul", () => {
    expect(outsideSettlementOf({ ...row, settlementVenue: "shop_till" })).toEqual({
      venue: "shop_till",
    });
    expect(outsideSettlementOf({ ...row, settlementVenue: "shop_till_prepaid" })).toEqual({
      venue: "shop_till_prepaid",
    });
  });

  it("facturée hors de l'application : le mode seul", () => {
    expect(outsideSettlementOf({ ...row, settlementVenue: "billed_outside" })).toEqual({
      venue: "billed_outside",
    });
  });

  it("par une application : son nom, et la référence `null` tant qu'elle n'est pas notée", () => {
    const thirdParty = {
      ...row,
      settlementVenue: "third_party_app",
      thirdPartyAppName: "Deliveroo",
    } as const;

    expect(outsideSettlementOf(thirdParty)).toEqual({
      venue: "third_party_app",
      appName: "Deliveroo",
      orderReference: null,
    });
    expect(outsideSettlementOf({ ...thirdParty, thirdPartyOrderReference: "DR-12" })).toEqual({
      venue: "third_party_app",
      appName: "Deliveroo",
      orderReference: "DR-12",
    });
  });

  it("refuse une application sans nom plutôt que d'en inventer un", () => {
    expect(() => outsideSettlementOf({ ...row, settlementVenue: "third_party_app" })).toThrow(
      /ord_1.*sans nom d'application/u,
    );
  });
});
