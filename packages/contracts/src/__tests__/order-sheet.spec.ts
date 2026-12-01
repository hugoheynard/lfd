import {
  atelierSheetSchema,
  clientSheetSchema,
  orderSheetSchema,
  staffSheetSchema,
} from "../order-sheet.js";

/**
 * Ce que ces cas éprouvent n'est pas « le schéma valide un objet valide » — il
 * le fait — mais **ce que la feuille refuse de laisser passer**.
 *
 * Le bon de commande porte une règle de sécurité : l'atelier ne voit aucun
 * montant, et le client ne voit ni nom d'étage tarifaire, ni prix d'entrée, ni
 * plancher. Tant qu'elle vit dans un rendu, elle s'applique à la main autant de
 * fois qu'il y a de formats. Ici elle est dans la **forme**, et c'est le schéma
 * qui la tient — y compris contre une projection qui se tromperait d'audience.
 *
 * ⚠️ **Le SKU a changé de camp le 2026-09-07.** Ce fichier affirmait que le
 * client ne le voit pas ; le bon de commande dessiné lui donne une colonne, et
 * c'est le dessin qui fait foi. Ce qui reste protégé — et c'est ce que la règle
 * visait vraiment — est la **grille tarifaire** : l'étage, le prix d'entrée et
 * le plancher, qui trois commandes empilées suffiraient à reconstituer.
 */

const FULFILLMENT = {
  method: "pickup" as const,
  address: null,
  pickupLabel: "Le Labo",
  window: null,
  contact: null,
  signatureRequired: false,
};

const CUSTOMER = { tradeName: "Trois Ponts", legalName: "SARL Trois Ponts" };

const COMMON = {
  orderId: "order_1",
  reference: "CMD-4812",
  placedAt: "2026-09-07T06:00:00.000Z",
  requestedFor: null,
  fulfillment: FULFILLMENT,
  note: "",
  origin: "self_service" as const,
  issuedAt: "2026-09-07T06:00:00.000Z",
  revision: 0,
  externalOrderNumber: null,
};

const MONEY = {
  subtotalCents: 128_460,
  discountCents: 12_846,
  discountAdjustment: null,
  deliveryFeeCents: 0,
  lateFeeCents: 0,
  vatCents: 6_360,
  vatShares: [{ rate: 5.5, amountCents: 6_360 }],
  pretaxCents: 115_614,
  totalCents: 121_974,
  currency: "EUR",
  settlement: "account",
};

describe("la feuille d'atelier", () => {
  it("n'a pas de montants, et n'en accepte pas qu'on lui en glisse", () => {
    const parsed = atelierSheetSchema.parse({
      ...COMMON,
      audience: "atelier",
      customer: CUSTOMER,
      lines: [{ sku: "PAIN-TRAD", productName: "Tradition", quantity: 12 }],
      // Une projection qui se tromperait d'audience : le schéma est la dernière
      // barrière avant le fournil, et il ne doit pas la laisser passer.
      money: MONEY,
    });

    expect(parsed).not.toHaveProperty("money");
  });

  it("garde le SKU — c'est par lui qu'on retrouve un article au four", () => {
    const parsed = atelierSheetSchema.parse({
      ...COMMON,
      audience: "atelier",
      customer: CUSTOMER,
      lines: [{ sku: "PAIN-TRAD", productName: "Tradition", quantity: 12 }],
    });

    expect(parsed.lines[0]?.sku).toBe("PAIN-TRAD");
  });
});

describe("la feuille du client", () => {
  const line = {
    sku: "PAT-ECLAIR",
    productName: "Éclair",
    quantity: 4,
    unitPriceMillicents: 210_000,
    vatRate: 0.055,
    lineTotalCents: 840,
    // Commande PROFESSIONNELLE : rien de scellé côté taxe comprise, donc le bon
    // se rend en hors taxe — l'état d'avant R3 (2026-09-21). `null` et non
    // absent : le champ est nullable, pas facultatif, et c'est ce qui force
    // chaque fabricant de feuille à dire laquelle des deux assiettes il tient.
    unitPriceTtcCents: null,
    lineTotalTtcCents: null,
    priceLabels: ["Promotion de rentrée"],
  };

  it("porte les montants — c'est l'objet même de la pièce", () => {
    const parsed = clientSheetSchema.parse({
      ...COMMON,
      audience: "client",
      variant: "pro",
      customerPhone: null,
      customer: CUSTOMER,
      lines: [line],
      money: MONEY,
    });

    expect(parsed.money.totalCents).toBe(121_974);
  });

  it("porte le SKU, et laisse la GRILLE à la porte", () => {
    // 🔴 Ce cas exigeait l'absence du SKU jusqu'au 2026-09-07. Le bon dessiné
    // lui donne une colonne, et l'exigence a suivi. Ce qui n'a PAS bougé est ce
    // que la règle protégeait vraiment : `entryPriceMillicents` et `floored`
    // disent comment un prix a été fabriqué, et trois commandes empilées
    // reconstitueraient la grille.
    const parsed = clientSheetSchema.parse({
      ...COMMON,
      audience: "client",
      variant: "pro",
      customerPhone: null,
      customer: CUSTOMER,
      lines: [{ ...line, entryPriceMillicents: 250_000, floored: true }],
      money: MONEY,
    });

    expect(parsed.lines[0]?.sku).toBe("PAT-ECLAIR");
    expect(parsed.lines[0]).not.toHaveProperty("entryPriceMillicents");
    expect(parsed.lines[0]).not.toHaveProperty("floored");
  });

  it("garde le LIBELLÉ de l'étage, qui lui est destiné", () => {
    const parsed = clientSheetSchema.parse({
      ...COMMON,
      audience: "client",
      variant: "pro",
      customerPhone: null,
      customer: CUSTOMER,
      lines: [line],
      money: MONEY,
    });

    expect(parsed.lines[0]?.priceLabels).toEqual(["Promotion de rentrée"]);
  });
});

describe("la feuille du staff", () => {
  it("ajoute ce qu'il faut pour répondre au téléphone", () => {
    const parsed = staffSheetSchema.parse({
      ...COMMON,
      audience: "staff",
      customer: CUSTOMER,
      lines: [
        {
          sku: "PAT-ECLAIR",
          productName: "Éclair",
          quantity: 4,
          unitPriceMillicents: 210_000,
          vatRate: 0.055,
          lineTotalCents: 840,
          // Feuille STAFF d'une commande professionnelle : aucune assiette
          // taxe comprise à montrer (R3, 2026-09-21).
          unitPriceTtcCents: null,
          lineTotalTtcCents: null,
          priceLabels: ["Promotion de rentrée"],
          entryPriceMillicents: 250_000,
          floored: false,
        },
      ],
      money: MONEY,
    });

    expect(parsed.lines[0]?.sku).toBe("PAT-ECLAIR");
    expect(parsed.lines[0]?.entryPriceMillicents).toBe(250_000);
  });

  it("accepte un tarif d'entrée absent sans le remplacer par le prix facturé", () => {
    // `null` couvre deux cas qu'on ne peut pas distinguer et qui se rendent
    // pareil : aucune règle n'a joué, ou la ligne ne porte aucune trace. Le
    // combler avec `unitPriceMillicents` affirmerait « aucune altération » sur
    // les seules commandes qu'on ne peut plus vérifier.
    const parsed = staffSheetSchema.parse({
      ...COMMON,
      audience: "staff",
      customer: CUSTOMER,
      lines: [
        {
          sku: "PAIN-TRAD",
          productName: "Tradition",
          quantity: 1,
          unitPriceMillicents: 120_000,
          vatRate: 0.055,
          lineTotalCents: 120,
          unitPriceTtcCents: null,
          lineTotalTtcCents: null,
          priceLabels: [],
          entryPriceMillicents: null,
          floored: false,
        },
      ],
      money: MONEY,
    });

    expect(parsed.lines[0]?.entryPriceMillicents).toBeNull();
  });
});

describe("l'union discriminée", () => {
  it("choisit le membre par l'audience, pas par la forme", () => {
    const atelier = orderSheetSchema.parse({
      ...COMMON,
      audience: "atelier",
      customer: CUSTOMER,
      lines: [{ sku: "PAIN-TRAD", productName: "Tradition", quantity: 2 }],
    });

    expect(atelier.audience).toBe("atelier");
    expect(atelier).not.toHaveProperty("money");
  });

  it("refuse une audience inconnue plutôt que de retomber sur un défaut", () => {
    const result = orderSheetSchema.safeParse({
      ...COMMON,
      audience: "comptable",
      lines: [],
    });

    expect(result.success).toBe(false);
  });

  it("refuse une feuille chiffrée sans ses montants", () => {
    const result = orderSheetSchema.safeParse({ ...COMMON, audience: "client", lines: [] });

    expect(result.success).toBe(false);
  });
});

describe("le tirage", () => {
  it("refuse une révision négative — un avenant ne se décompte pas", () => {
    const result = atelierSheetSchema.safeParse({
      ...COMMON,
      revision: -1,
      audience: "atelier",
      customer: CUSTOMER,
      lines: [],
    });

    expect(result.success).toBe(false);
  });

  it("accepte la révision zéro : la commande d'origine n'est pas une absence", () => {
    const parsed = atelierSheetSchema.parse({
      ...COMMON,
      audience: "atelier",
      customer: CUSTOMER,
      lines: [],
    });

    expect(parsed.revision).toBe(0);
  });
});

describe("la référence de commande donnée par le client", () => {
  it("voyage sur les trois feuilles, à côté de notre référence", () => {
    const parsed = atelierSheetSchema.parse({
      ...COMMON,
      externalOrderNumber: "PO-2026-0778",
      audience: "atelier",
      customer: CUSTOMER,
      lines: [],
    });

    expect([parsed.reference, parsed.externalOrderNumber]).toEqual(["CMD-4812", "PO-2026-0778"]);
  });

  it("refuse une référence vide : l'absence s'écrit `null`", () => {
    expect(() =>
      atelierSheetSchema.parse({
        ...COMMON,
        externalOrderNumber: "",
        audience: "atelier",
        customer: CUSTOMER,
        lines: [],
      }),
    ).toThrow();
  });
});
