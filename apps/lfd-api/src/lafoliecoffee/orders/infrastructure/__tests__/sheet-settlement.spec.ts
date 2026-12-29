import { sheetSettlementOf } from "../sheet-settlement.js";

describe("sheetSettlementOf — la colonne Règlement du tableau des retraits", () => {
  it("à la caisse de la boutique au retrait : « À régler »", () => {
    expect(sheetSettlementOf("shop_till", { venue: "shop_till" })).toEqual({
      kind: "to_collect",
      label: "À régler",
    });
  });

  it("déjà réglée à la boutique : « Prépayé boutique »", () => {
    expect(sheetSettlementOf("shop_till_prepaid", { venue: "shop_till_prepaid" })).toEqual({
      kind: "prepaid",
      label: "Prépayé boutique",
    });
  });

  it("par une application tierce : son nom et sa référence", () => {
    const outside = {
      venue: "third_party_app",
      appName: "Weezevent",
      orderReference: "8841",
    } as const;
    expect(sheetSettlementOf("third_party_app", outside)).toEqual({
      kind: "prepaid",
      label: "Prépayé Weezevent n° 8841",
    });
  });

  it("par une application tierce sans référence : « référence non notée »", () => {
    const outside = {
      venue: "third_party_app",
      appName: "Weezevent",
      orderReference: null,
    } as const;
    expect(sheetSettlementOf("third_party_app", outside)).toEqual({
      kind: "prepaid",
      label: "Prépayé Weezevent — référence non notée",
    });
  });

  it("une référence faite d'espaces se dit non notée", () => {
    const outside = { venue: "third_party_app", appName: "Sumup", orderReference: "  " } as const;
    expect(sheetSettlementOf("third_party_app", outside)?.label).toBe(
      "Prépayé Sumup — référence non notée",
    );
  });

  it("facturée hors de l'application : le dit, sans rien à encaisser ni « prépayé »", () => {
    expect(sheetSettlementOf("billed_outside", { venue: "billed_outside" })).toEqual({
      kind: "account",
      label: "Facturée hors de l'application",
    });
  });

  it("encaissée par carte : « Payé en ligne »", () => {
    expect(sheetSettlementOf("paid", null)).toEqual({ kind: "online", label: "Payé en ligne" });
  });

  it("au compte : « Au compte »", () => {
    expect(sheetSettlementOf("account", null)).toEqual({ kind: "account", label: "Au compte" });
  });

  it.each(["due", "free", "offered", "in_house"] as const)(
    "%s : rien à dire au comptoir, `null` plutôt qu'un libellé deviné",
    (regime) => {
      expect(sheetSettlementOf(regime, null)).toBeNull();
    },
  );
});
