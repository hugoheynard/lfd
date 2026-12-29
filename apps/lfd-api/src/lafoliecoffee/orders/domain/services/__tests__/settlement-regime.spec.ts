import { isOfferRegime, offerMarkOf, settlementRegimeOf } from "../settlement-regime.js";

describe("settlementRegimeOf", () => {
  it("une commande différée et non nulle est au compte", () => {
    expect(settlementRegimeOf("not_required", 1250, null, false, null)).toBe("account");
  });
  it("une commande à total nul est gratuite, pas au compte", () => {
    expect(settlementRegimeOf("not_required", 0, null, false, null)).toBe("free");
  });
  it.each(["pending", "failed"] as const)("un règlement %s est dû", (status) => {
    expect(settlementRegimeOf(status, 1250, null, false, null)).toBe("due");
  });
  it.each(["paid", "refunded"] as const)("un règlement %s a été payé", (status) => {
    expect(settlementRegimeOf(status, 1250, null, false, null)).toBe("paid");
  });
  it("une commande à régler à la caisse de la boutique n'est pas au compte", () => {
    expect(settlementRegimeOf("not_required", 1250, "shop_till", false, null)).toBe("shop_till");
  });
  it("🔴 une commande offerte est « offerte », jamais « gratuite » ni au compte", () => {
    expect(settlementRegimeOf("not_required", 0, null, true, null)).toBe("offered");
  });
  it("le lieu prime, même sur un total nul", () => {
    expect(settlementRegimeOf("not_required", 0, "shop_till", false, null)).toBe("shop_till");
  });
  /**
   * Régression : un lieu neuf tombait dans « au compte » (son statut est
   * `not_required`), donc l'annulation disait « rien ne sera facturé ».
   */
  it.each(["shop_till_prepaid", "third_party_app", "billed_outside"] as const)(
    "🔴 un règlement hors système %s est son propre régime, jamais « au compte »",
    (venue) => {
      expect(settlementRegimeOf("not_required", 1250, venue, false, null)).toBe(venue);
      expect(settlementRegimeOf("not_required", 0, venue, false, "account")).toBe(venue);
    },
  );
  it("🔴 une commande interne est « interne », ni offerte ni au compte", () => {
    expect(settlementRegimeOf("not_required", 0, null, "in_house", null)).toBe("in_house");
  });
});

describe("settlementRegimeOf — le règlement voulu à la passation (plan des commandes à zéro, § 2.1)", () => {
  it("🔴 une commande à zéro VOULUE au compte est au compte : une vente ramenée à zéro", () => {
    expect(settlementRegimeOf("not_required", 0, null, false, "account")).toBe("account");
  });
  it("une commande à zéro dont la carte était choisie reste gratuite", () => {
    expect(settlementRegimeOf("not_required", 0, null, false, "card")).toBe("free");
  });
  it("une commande à zéro d'avant la colonne (`null`) reste gratuite : rien de rétroactif", () => {
    expect(settlementRegimeOf("not_required", 0, null, false, null)).toBe("free");
  });
  it("l'offre et le lieu priment sur le règlement voulu", () => {
    expect(settlementRegimeOf("not_required", 0, null, true, "account")).toBe("offered");
    expect(settlementRegimeOf("not_required", 0, null, "in_house", "account")).toBe("in_house");
    expect(settlementRegimeOf("not_required", 0, "shop_till", false, "account")).toBe("shop_till");
  });
  it("une carte payée reste payée, quel que soit le règlement voulu", () => {
    expect(settlementRegimeOf("paid", 1250, null, false, "card")).toBe("paid");
  });
});

describe("offerMarkOf", () => {
  it("lit la nature de la ligne", () => {
    expect(offerMarkOf(null)).toBe(false);
    expect(offerMarkOf("tasting")).toBe(true);
    expect(offerMarkOf("in_house")).toBe("in_house");
  });
});

describe("isOfferRegime", () => {
  it("une offre et une commande interne ne demandent rien ; les autres régimes si", () => {
    expect(isOfferRegime("offered")).toBe(true);
    expect(isOfferRegime("in_house")).toBe(true);
    expect(isOfferRegime("free")).toBe(false);
    expect(isOfferRegime("account")).toBe(false);
  });
});
