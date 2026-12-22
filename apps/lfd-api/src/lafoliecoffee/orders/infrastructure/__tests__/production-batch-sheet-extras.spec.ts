import {
  productionBatchSheetExtrasOf,
  type ProductionBatchSheetExtrasRow,
} from "../production-batch-sheet-extras.js";

/** Un particulier en retrait, à régler à la caisse de la boutique. */
const PUBLIC_PICKUP: ProductionBatchSheetExtrasRow = {
  id: "ord_1",
  clientele: "public",
  paymentStatus: "pending",
  totalCents: 1250,
  offerNature: null,
  intendedSettlement: null,
  settlementVenue: "shop_till",
  thirdPartyAppName: null,
  thirdPartyOrderReference: null,
  fulfillmentMethod: "pickup",
  company: null,
  placedBy: { phone: "06 12 34 56 78" },
};

describe("productionBatchSheetExtrasOf — ce que la fiche de l'aperçu ajoute", () => {
  it("un particulier sans contact convenu : son propre téléphone, « À régler »", () => {
    expect(productionBatchSheetExtrasOf(PUBLIC_PICKUP, null, null)).toEqual({
      clientele: "public",
      pickupSiteId: null,
      customerPhone: "06 12 34 56 78",
      settlement: { kind: "to_collect", label: "À régler" },
    });
  });

  it("le contact convenu sur la commande passe devant l'acheteur", () => {
    const contact = { source: "order", name: "Paul", phone: "07 00 00 00 01" } as const;
    expect(productionBatchSheetExtrasOf(PUBLIC_PICKUP, contact, null).customerPhone).toBe(
      "07 00 00 00 01",
    );
  });

  it("un pro se replie sur son détenteur, jamais sur l'acheteur", () => {
    const pro = { ...PUBLIC_PICKUP, clientele: "pro" as const, company: {} };
    const holder = { source: "holder", name: "Titulaire", phone: "" } as const;
    expect(productionBatchSheetExtrasOf(pro, holder, null).customerPhone).toBe("");
  });

  it("une application tierce : son nom et sa référence, comme au dossier figé", () => {
    const thirdParty = {
      ...PUBLIC_PICKUP,
      settlementVenue: "third_party_app" as const,
      thirdPartyAppName: "Weezevent",
      thirdPartyOrderReference: "8841",
    };
    expect(productionBatchSheetExtrasOf(thirdParty, null, null).settlement).toEqual({
      kind: "prepaid",
      label: "Prépayé Weezevent n° 8841",
    });
  });

  it("une commande offerte ne dit rien au comptoir", () => {
    const offered = { ...PUBLIC_PICKUP, offerNature: "gift" };
    expect(productionBatchSheetExtrasOf(offered, null, null).settlement).toBeNull();
  });

  it("le point de retrait figé donne son site ; une livraison n'en a pas", () => {
    const snapshot = {
      label: "Boutique Centre",
      ligne1: "1 rue du Four",
      ligne2: "",
      codePostal: "73320",
      ville: "Tignes",
      pays: "France",
      siteId: "site_centre",
    };
    expect(productionBatchSheetExtrasOf(PUBLIC_PICKUP, null, snapshot).pickupSiteId).toBe(
      "site_centre",
    );
    const delivery = { ...PUBLIC_PICKUP, fulfillmentMethod: "delivery" };
    expect(productionBatchSheetExtrasOf(delivery, null, snapshot).pickupSiteId).toBeNull();
  });
});
