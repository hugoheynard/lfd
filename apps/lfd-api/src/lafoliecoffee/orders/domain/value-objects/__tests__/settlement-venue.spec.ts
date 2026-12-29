import { ensureShopTillPickup } from "../../services/shop-till-rules.js";
import {
  allowsNoShow,
  collectsAtHandover,
  customerMailsAllowed,
  customerRevisesOnline,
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

/** Facturée par l'organisateur d'un événement : le lieu ne dit rien du paiement. */
describe("billed_outside — facturée hors de l'application", () => {
  it("rien ne s'encaisse à la remise : elle se livre donc comme elle se retire", () => {
    expect(collectsAtHandover("billed_outside")).toBe(false);
    expect(() => ensureShopTillPickup("delivery", "billed_outside")).not.toThrow();
  });

  it("🔴 aucun e-mail au client, aucune modification par lui", () => {
    expect(customerMailsAllowed("billed_outside")).toBe(false);
    expect(customerRevisesOnline("billed_outside")).toBe(false);
  });

  it("🔴 « non retirée » ne vaut que pour les trois autres lieux", () => {
    expect(SETTLEMENT_VENUES.filter(allowsNoShow)).toEqual([
      "shop_till",
      "shop_till_prepaid",
      "third_party_app",
    ]);
    expect(allowsNoShow(null)).toBe(false);
  });

  it("les autres lieux laissent le client modifier en ligne", () => {
    expect(SETTLEMENT_VENUES.filter((venue) => !customerRevisesOnline(venue))).toEqual([
      "billed_outside",
    ]);
    expect(customerRevisesOnline(null)).toBe(true);
  });
});
