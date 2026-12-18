import {
  collectsAtHandover,
  customerMailsAllowed,
  isSettledOutsideUs,
  SETTLEMENT_VENUES,
} from "../settlement-venue.js";

describe("les questions qu'on pose au lieu de règlement", () => {
  it.each(SETTLEMENT_VENUES)("%s est réglée hors de chez nous", (venue) => {
    expect(isSettledOutsideUs(venue)).toBe(true);
  });

  it("une commande sans lieu se règle chez nous", () => {
    expect(isSettledOutsideUs(null)).toBe(false);
  });

  it("🔴 seule la caisse au retrait encaisse au comptoir : un prépayé n'a rien à prendre", () => {
    expect(collectsAtHandover("shop_till")).toBe(true);
    expect(collectsAtHandover("shop_till_prepaid")).toBe(false);
    expect(collectsAtHandover("third_party_app")).toBe(false);
    expect(collectsAtHandover(null)).toBe(false);
  });

  it("🔴 on n'écrit jamais au client d'une application tierce", () => {
    expect(customerMailsAllowed("third_party_app")).toBe(false);
    expect(customerMailsAllowed("shop_till")).toBe(true);
    expect(customerMailsAllowed("shop_till_prepaid")).toBe(true);
    expect(customerMailsAllowed(null)).toBe(true);
  });
});
