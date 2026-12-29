import { dayDossierFrom } from "../day-dossier.js";
import { pickupTableOf, pickupTableSummaryOf } from "../day-dossier-pickup-table.js";
import {
  DEFAULT_DOSSIER_COPIES,
  DOSSIER_PARTS,
  WHOLE_DOSSIER,
  isWholeDossier,
  sheetOrderIdsOf,
  tabledOrderOf,
} from "../day-dossier-selection.js";
import { croissants, publicDetails, publicPickup } from "./pickup-table-fixtures.js";

const HOUSE_PARTS = new Set(DOSSIER_PARTS);

describe("le tableau des retraits particuliers — qui y entre", () => {
  const pickup = publicPickup("ORD-1", "Boutique Centre", null);

  it("au format tableau, prend le particulier en retrait", () => {
    expect(tabledOrderOf(pickup, "table")).toBe(true);
    expect(tabledOrderOf(pickup, "sheets")).toBe(false);
  });

  it("laisse sa fiche à un pro, à une livraison, et à une clientèle inconnue", () => {
    expect(tabledOrderOf({ ...pickup, clientele: "pro" }, "table")).toBe(false);
    expect(tabledOrderOf({ ...pickup, fulfillmentMethod: "delivery" }, "table")).toBe(false);
    expect(tabledOrderOf({ ...pickup, clientele: null }, "table")).toBe(false);
  });

  it("n'attend pas le BL d'une commande du tableau", () => {
    const pro = { ...publicPickup("ORD-2", "Boutique Centre", null), clientele: "pro" as const };
    expect(sheetOrderIdsOf([pickup, pro], "table")).toEqual(["id-ORD-2"]);
    expect(sheetOrderIdsOf([pickup, pro], "sheets")).toEqual(["id-ORD-1", "id-ORD-2"]);
  });

  it("au format « tableau et BL », la range au tableau et attend son BL", () => {
    expect(tabledOrderOf(pickup, "table_and_notes")).toBe(true);
    expect(sheetOrderIdsOf([pickup], "table_and_notes")).toEqual(["id-ORD-1"]);
  });

  it("monte le tableau sans retirer la commande des fiches comptées ni des totaux", () => {
    const pro = { ...publicPickup("ORD-2", "Boutique Centre", null), clientele: "pro" as const };
    const source = { mode: "shelf" as const, shelves: new Map() };
    const dossier = dayDossierFrom(
      [pickup, pro],
      source,
      [],
      false,
      "quantity",
      "reference",
      "table",
    );

    expect(dossier.pickupTable.flatMap((site) => site.rows.map((row) => row.orderId))).toEqual([
      "id-ORD-1",
    ]);
    expect(dossier.sheets).toHaveLength(2);
    expect(dossier.pieces).toBe(4);
    expect(dayDossierFrom([pickup], source).pickupTable).toEqual([]);
  });
});

describe("le tableau des retraits particuliers — le format d'un tirage", () => {
  it("un tirage qui force le format de la maison reste le dossier rangé", () => {
    expect(
      isWholeDossier(
        { ...WHOLE_DOSSIER, layout: "table" },
        DEFAULT_DOSSIER_COPIES,
        HOUSE_PARTS,
        "table",
      ),
    ).toBe(true);
  });

  it("un tirage qui force l'autre format est un extrait", () => {
    expect(
      isWholeDossier(
        { ...WHOLE_DOSSIER, layout: "sheets" },
        DEFAULT_DOSSIER_COPIES,
        HOUSE_PARTS,
        "table",
      ),
    ).toBe(false);
    expect(isWholeDossier({ ...WHOLE_DOSSIER, layout: "table" })).toBe(false);
  });

  it("compte un exemplaire du tableau par défaut", () => {
    expect(DEFAULT_DOSSIER_COPIES.pickupTable).toBe(1);
    expect(DOSSIER_PARTS.indexOf("pickupTable")).toBe(DOSSIER_PARTS.indexOf("orders") + 1);
  });
});

describe("pickupTableOf — le classement", () => {
  it("par point de retrait, puis par heure, sans heure en dernier, puis par client et référence", () => {
    const orders = [
      publicPickup(
        "ORD-5",
        "Boutique Village",
        publicDetails("Abel", { start: "08:00", end: "09:00" }),
      ),
      publicPickup("ORD-4", "Boutique Centre", publicDetails("Zoé", null)),
      publicPickup(
        "ORD-3",
        "Boutique Centre",
        publicDetails("Martin", { start: "16:00", end: "17:00" }),
      ),
      publicPickup(
        "ORD-2",
        "Boutique Centre",
        publicDetails("Durand", { start: null, end: "09:30" }),
      ),
      publicPickup(
        "ORD-1",
        "Boutique Centre",
        publicDetails("Bernard", { start: "16:00", end: "16:30" }),
      ),
      publicPickup(
        "ORD-0",
        "Boutique Centre",
        publicDetails("Bernard", { start: "16:00", end: "16:30" }),
      ),
    ];

    const sites = pickupTableOf(orders);

    expect(sites.map((site) => site.label)).toEqual(["Boutique Centre", "Boutique Village"]);
    expect(sites[0]?.rows.map((row) => row.reference)).toEqual([
      "ORD-2",
      "ORD-0",
      "ORD-1",
      "ORD-3",
      "ORD-4",
    ]);
  });

  it("écrit l'heure, le téléphone en entier, le règlement et la note ; omet ce qui n'est pas figé", () => {
    const [site] = pickupTableOf([
      publicPickup(
        "ORD-1",
        "Boutique Centre",
        publicDetails("Durand", { start: null, end: "09:30" }, { note: "Sans sucre" }),
      ),
      publicPickup("ORD-2", "Boutique Centre", null),
    ]);
    const [first, second] = site?.rows ?? [];

    expect(first).toMatchObject({
      customerName: "Durand",
      time: "avant 09:30",
      phone: "06 12 34 56 78",
      settlement: "À régler",
      note: "Sans sucre",
    });
    expect(second).toMatchObject({ time: "", phone: "", settlement: null, note: null });
  });

  it("écrit un article au poids dans son unité, et ses options dessous", () => {
    const [site] = pickupTableOf([
      publicPickup("ORD-1", "Boutique Centre", publicDetails("Durand", null), [
        {
          sku: "PAI-001",
          productName: "Pain de campagne",
          quantity: 1250,
          saleUnit: "weight",
          options: [{ groupName: "Tranchage", choiceLabel: "tranché", quantity: 1250 }],
        },
      ]),
    ]);

    expect(site?.rows[0]?.lines).toEqual([
      { figure: "1,25 kg", productName: "Pain de campagne", options: "Tranchage : tranché" },
    ]);
  });
});

describe("pickupTableSummaryOf — le récapitulatif d'un point de retrait", () => {
  it("additionne les produits du point, les pièces en ×, le poids dans son unité", () => {
    const [site] = pickupTableOf([
      publicPickup("ORD-1", "Boutique Centre", null, [croissants(2)]),
      publicPickup("ORD-2", "Boutique Centre", null, [
        croissants(3),
        { sku: "PAI-001", productName: "Comté", quantity: 500, saleUnit: "weight" },
      ]),
      publicPickup("ORD-3", "Boutique Centre", null, [
        { sku: "PAI-001", productName: "Comté", quantity: 750, saleUnit: "weight" },
      ]),
    ]);

    expect(pickupTableSummaryOf(site?.products ?? [])).toBe("Comté 1,25 kg · Croissant ×5");
  });
});
