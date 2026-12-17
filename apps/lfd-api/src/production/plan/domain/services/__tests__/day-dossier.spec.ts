import { type CatalogFamilyView } from "@lfd/contracts";
import {
  type DossierSheetOrder,
  SHELF_LABEL_OFF_CATALOG,
  SHELF_LABEL_UNKNOWN,
} from "@lfd/backoffice-contracts";

import type { ProductionOrderSnapshot } from "../../../../day/index.js";
import { dayDossierFrom, dayDossierOf } from "../day-dossier.js";

/**
 * **Le dossier du jour, monté** — récapitulatif par rayon et pile de bons, en
 * fonction pure. Aucune date : rien ici ne se compare à l'horloge.
 */
const VIENNOISERIES: CatalogFamilyView = { id: "fam-vien", name: "Viennoiseries", position: 0 };
const PAINS: CatalogFamilyView = { id: "fam-pain", name: "Pains", position: 1 };

function order(
  reference: string,
  lines: readonly [sku: string, name: string, quantity: number][],
): ProductionOrderSnapshot {
  return {
    packed: null,
    orderId: `id-${reference}`,
    rank: 1,
    reference,
    customerLabel: `Client ${reference}`,
    fulfillmentMethod: "pickup",
    destination: "Boutique",
    dueAt: null,
    clientele: null,
    siteId: null,
    offPlan: false,
    sheetDetails: null,
    lines: lines.map(([sku, productName, quantity]) => ({
      sku,
      productName,
      quantity,
      saleUnit: "piece",
    })),
  };
}

const ORDERS = [
  order("ORD-0003", [["PAI-SEI", "Pain de seigle", 2]]),
  order("ORD-0001", [
    ["VIE-001", "Croissant", 40],
    ["VIE-002", "Pain au chocolat", 40],
  ]),
  order("ORD-0002", [
    ["VIE-001", "Croissant", 10],
    ["OLD-001", "Retiré", 1],
  ]),
];

const SHELVES = new Map([
  ["VIE-001", VIENNOISERIES],
  ["VIE-002", VIENNOISERIES],
  ["PAI-SEI", PAINS],
]);

describe("dayDossierOf", () => {
  it("empile les bons par référence, quel que soit l'ordre reçu", () => {
    const dossier = dayDossierOf(ORDERS, SHELVES);
    expect(dossier.sheets.map((sheet) => sheet.reference)).toEqual([
      "ORD-0001",
      "ORD-0002",
      "ORD-0003",
    ]);
  });

  it("additionne par SKU, compte les commandes, et range par rayon dans l'ordre du référentiel", () => {
    const dossier = dayDossierOf(ORDERS, SHELVES);
    expect(dossier.recap.map((group) => [group.label, group.quantity])).toEqual([
      ["Viennoiseries", 90],
      ["Pains", 2],
      [SHELF_LABEL_OFF_CATALOG, 1],
    ]);
    expect(dossier.recap[0]?.lines).toEqual([
      {
        sku: "VIE-001",
        productName: "Croissant",
        quantity: 50,
        orderCount: 2,
        saleUnit: "piece",
        resupplyQuantity: 0,
        resupplyCount: 0,
      },
      {
        sku: "VIE-002",
        productName: "Pain au chocolat",
        quantity: 40,
        orderCount: 1,
        saleUnit: "piece",
        resupplyQuantity: 0,
        resupplyCount: 0,
      },
    ]);
    expect(dossier.pieces).toBe(93);
  });

  it("dit « Rayon inconnu », jamais « Hors catalogue », quand les rayons n'ont pas été lus", () => {
    const dossier = dayDossierOf(ORDERS, null);
    expect(dossier.recap.map((group) => group.label)).toEqual([SHELF_LABEL_UNKNOWN]);
  });

  it("à quantité égale, range par nom — deux tirages rendent la même feuille", () => {
    const dossier = dayDossierOf(
      [
        order("A", [
          ["Z", "Zeste", 5],
          ["B", "Brioche", 5],
        ]),
      ],
      new Map(),
    );
    expect(dossier.recap[0]?.lines.map((line) => line.productName)).toEqual(["Brioche", "Zeste"]);
  });

  /**
   * Régression R3d-bis : la fiche de poste viennoiserie ne comptait pas le
   * réassort d'une journée arrêtée (Hugo, 2026-10-21) — il était à part.
   */
  it("compte les réassorts DANS les fiches de poste, part lisible, total d'abord", () => {
    const dossier = dayDossierOf(ORDERS, SHELVES, [
      {
        resupplyId: "r-2",
        siteId: "site-v",
        siteLabel: "Village",
        name: null,
        servedByTransfer: true,
        arrivalBy: null,
        lines: [{ sku: "VIE-001", productName: "Croissant", quantity: 6, saleUnit: "piece" }],
      },
      {
        resupplyId: "r-1",
        siteId: "site-v",
        siteLabel: "Village",
        name: null,
        servedByTransfer: true,
        arrivalBy: null,
        lines: [
          { sku: "VIE-001", productName: "Croissant", quantity: 6, saleUnit: "piece" },
          { sku: "VIE-002", productName: "Pain au chocolat", quantity: 10, saleUnit: "piece" },
        ],
      },
      {
        resupplyId: "r-3",
        siteId: "site-l",
        siteLabel: null,
        name: null,
        servedByTransfer: false,
        arrivalBy: null,
        lines: [{ sku: "PAI-SEI", productName: "Pain de seigle", quantity: 3, saleUnit: "piece" }],
      },
    ]);
    expect(dossier.recap[0]).toEqual({
      label: "Viennoiseries",
      quantity: 112,
      resupplyQuantity: 22,
      lines: [
        {
          sku: "VIE-001",
          productName: "Croissant",
          quantity: 62,
          orderCount: 2,
          saleUnit: "piece",
          resupplyQuantity: 12,
          resupplyCount: 2,
        },
        {
          sku: "VIE-002",
          productName: "Pain au chocolat",
          quantity: 50,
          orderCount: 1,
          saleUnit: "piece",
          resupplyQuantity: 10,
          resupplyCount: 1,
        },
      ],
      roles: new Map(),
    });
    expect(dossier.pieces).toBe(118);
    expect(dossier.resupplyPieces).toBe(25);
    // Un bon par réassort, non fusionné : par point, puis par identifiant.
    expect(dossier.resupplySheets.map((sheet) => sheet.resupplyId)).toEqual(["r-3", "r-1", "r-2"]);
  });

  /**
   * Régression : « dont N de réassort » additionnait les grammes d'un
   * réassort au poids aux pièces du rayon — 2 000 g de gravlax en faisaient
   * « dont 2006 de réassort » (bâti des restes du circuit du jour J).
   */
  it("ne mêle jamais les grammes d'un réassort au poids aux pièces du rayon", () => {
    const shelves = new Map([...SHELVES, ["GRA-001", VIENNOISERIES]]);
    const dossier = dayDossierOf([], shelves, [
      {
        resupplyId: "r-1",
        siteId: "site-v",
        siteLabel: "Village",
        name: null,
        servedByTransfer: true,
        arrivalBy: null,
        lines: [
          { sku: "VIE-001", productName: "Croissant", quantity: 6, saleUnit: "piece" },
          { sku: "GRA-001", productName: "Gravlax", quantity: 2000, saleUnit: "weight" },
        ],
      },
    ]);
    const group = dossier.recap[0];
    expect(group?.quantity).toBe(7);
    expect(group?.resupplyQuantity).toBe(7);
    expect(group?.lines.find((line) => line.sku === "GRA-001")).toMatchObject({
      quantity: 2000,
      resupplyQuantity: 2000,
      resupplyCount: 1,
    });
    expect(dossier.pieces).toBe(7);
    expect(dossier.resupplyPieces).toBe(7);
  });

  it("monte un dossier de réassorts seuls : fiches de poste et bons de réassort, sans bon de commande", () => {
    const dossier = dayDossierOf([], SHELVES, [
      {
        resupplyId: "r-1",
        siteId: "site-v",
        siteLabel: "Village",
        name: null,
        servedByTransfer: true,
        arrivalBy: null,
        lines: [{ sku: "VIE-001", productName: "Croissant", quantity: 18, saleUnit: "piece" }],
      },
    ]);
    expect(dossier.sheets).toEqual([]);
    expect(dossier.recap.map((group) => [group.label, group.quantity])).toEqual([
      ["Viennoiseries", 18],
    ]);
    expect(dossier.resupplySheets).toHaveLength(1);
    expect(dossier.pieces).toBe(18);
    expect(dossier.resupplyPieces).toBe(18);
  });

  describe("sous-catégories (rangement par racine, 2026-10-30)", () => {
    const VIEN_ROOT = { id: "fam-vien", name: "Viennoiseries", position: 0 };
    const FINE: CatalogFamilyView = {
      id: "fam-fine",
      name: "Viennoiserie fine",
      position: 3,
      root: VIEN_ROOT,
    };
    const NESTED = new Map<string, CatalogFamilyView>([
      ["VIE-001", { ...VIENNOISERIES, root: VIEN_ROOT }],
      ["VIE-002", FINE],
      ["PAI-SEI", PAINS],
    ]);

    it("une sous-catégorie tombe dans la page de sa racine, sans page à elle", () => {
      const dossier = dayDossierOf(ORDERS, NESTED);

      expect(dossier.recap.map((group) => group.label)).toEqual([
        "Viennoiseries",
        "Pains",
        "Hors catalogue",
      ]);
      expect(dossier.recap[0]?.lines.map((line) => line.sku)).toEqual(["VIE-001", "VIE-002"]);
      expect(dossier.recap[0]?.intertitles).toBeUndefined();
    });

    it("le réglage posé range par sous-catégorie et pose son intertitre", () => {
      const dossier = dayDossierOf(
        [
          order("ORD-0009", [
            ["VIE-002", "Pain au chocolat", 90],
            ["VIE-001", "Croissant", 5],
          ]),
        ],
        NESTED,
        [],
        true,
      );

      // La racine d'abord, sans intertitre — même si la sous-catégorie pèse plus.
      expect(dossier.recap[0]?.lines.map((line) => line.sku)).toEqual(["VIE-001", "VIE-002"]);
      expect([...(dossier.recap[0]?.intertitles ?? new Map())]).toEqual([
        ["VIE-002", "Viennoiserie fine"],
      ]);
    });
  });

  describe("l'ordre des produits dans une catégorie", () => {
    const FINE: CatalogFamilyView = {
      id: "fam-fine",
      name: "Viennoiserie fine",
      position: 1,
      root: { id: "fam-vien", name: "Viennoiseries", position: 0 },
    };
    const BATCH = [
      order("ORD-0001", [
        ["VIE-003", "Pain au lait", 90],
        ["VIE-002", "Éclair", 5],
        ["VIE-001", "Croissant", 40],
        ["FIN-002", "Roulé", 70],
        ["FIN-001", "Brioche", 1],
      ]),
    ];
    const SOURCE = {
      mode: "shelf" as const,
      shelves: new Map([
        ["VIE-001", VIENNOISERIES],
        ["VIE-002", VIENNOISERIES],
        ["VIE-003", VIENNOISERIES],
        ["FIN-001", FINE],
        ["FIN-002", FINE],
      ]),
    };
    const names = (showSubcategories: boolean, lineOrder?: "quantity" | "alphabetical") =>
      dayDossierFrom(BATCH, SOURCE, [], showSubcategories, lineOrder).recap.map((group) =>
        group.lines.map((line) => line.productName),
      );

    it("sans réglage, la plus grosse quantité d'abord", () => {
      expect(names(false)).toEqual([["Pain au lait", "Roulé", "Croissant", "Éclair", "Brioche"]]);
    });

    it("par ordre alphabétique, accents compris", () => {
      expect(names(false, "alphabetical")).toEqual([
        ["Brioche", "Croissant", "Éclair", "Pain au lait", "Roulé"],
      ]);
    });

    it("sous-catégories affichées : l'alphabet dans chacune, l'intertitre sur sa première ligne", () => {
      const [group] = dayDossierFrom(BATCH, SOURCE, [], true, "alphabetical").recap;
      expect(group?.lines.map((line) => line.productName)).toEqual([
        "Croissant",
        "Éclair",
        "Pain au lait",
        "Brioche",
        "Roulé",
      ]);
      expect(group?.intertitles?.get("FIN-001")).toBe("Viennoiserie fine");
    });
  });
});

describe("dayDossierFrom — l'ordre des fiches de commande", () => {
  const sheet = (reference: string, customerLabel: string, dueAt: string | null) => ({
    ...order(reference, [["VIE-001", "Croissant", 1]]),
    customerLabel,
    dueAt,
  });
  const ORDERS = [
    sheet("ORD-4", "Zinc", "07:00"),
    sheet("ORD-3", "Alpage", null),
    sheet("ORD-2", "Épicerie", "07:00"),
    sheet("ORD-1", "Chalet", "09:00"),
  ];
  const sorted = (order: DossierSheetOrder) =>
    dayDossierFrom(
      ORDERS,
      { mode: "shelf", shelves: null },
      [],
      false,
      "quantity",
      order,
    ).sheets.map(({ reference }) => reference);

  it.each([
    ["reference", ["ORD-1", "ORD-2", "ORD-3", "ORD-4"]],
    ["due_time", ["ORD-2", "ORD-4", "ORD-1", "ORD-3"]],
    ["customer", ["ORD-3", "ORD-1", "ORD-2", "ORD-4"]],
    ["due_time_customer", ["ORD-2", "ORD-4", "ORD-1", "ORD-3"]],
  ] as const)("%s", (order, expected) => {
    expect(sorted(order)).toEqual(expected);
  });

  it("à la même heure, « puis par client » range par nom, l'heure seule par numéro", () => {
    const same = [sheet("ORD-1", "Zinc", "07:00"), sheet("ORD-2", "Alpage", "07:00")];
    const names = (order: DossierSheetOrder) =>
      dayDossierFrom(
        same,
        { mode: "shelf", shelves: null },
        [],
        false,
        "quantity",
        order,
      ).sheets.map(({ customerLabel }) => customerLabel);
    expect(names("due_time")).toEqual(["Zinc", "Alpage"]);
    expect(names("due_time_customer")).toEqual(["Alpage", "Zinc"]);
  });
});
