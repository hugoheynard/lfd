import type { EventSaleUnit } from "../../../../event/domain/entities/event-line.js";
import type { PurchaseOrderLine } from "../../../../purchase-order/domain/value-objects/purchase-order-content.js";
import { supplyBasket, supplyOrderNote } from "../supply-basket.js";

const SHELF = new Map<string, EventSaleUnit>([
  ["VIE-001", "piece"],
  ["TOM-001", "weight"],
]);

function line(over: Partial<PurchaseOrderLine> = {}): PurchaseOrderLine {
  return {
    lineId: "l1",
    section: null,
    label: "Croissant",
    item: { kind: "article", sku: "VIE-001", saleUnit: "piece" },
    quantity: 12,
    note: null,
    ...over,
  };
}

const tomme = (saleUnit: EventSaleUnit, quantity: number) =>
  line({ label: "Tomme", item: { kind: "article", sku: "TOM-001", saleUnit }, quantity });

describe("supplyBasket", () => {
  it("met au panier les produits du rayon, en grammes au poids", () => {
    expect(supplyBasket([line(), tomme("weight", 1500)], SHELF)).toEqual({
      lines: [
        { sku: "VIE-001", label: "Croissant", saleUnit: "piece", quantity: 12, note: null },
        { sku: "TOM-001", label: "Tomme", saleUnit: "weight", quantity: 1500, note: null },
      ],
      leftOut: [],
    });
  });

  it("laisse dehors un libellé libre et un produit hors du rayon, quantité prête à lire", () => {
    const boules = line({ label: "Boules", item: { kind: "free", unit: "pièce" }, quantity: 42 });
    const absent = line({ item: { kind: "article", sku: "ABSENT", saleUnit: "piece" } });
    expect(supplyBasket([{ ...boules, note: "14 de chaque" }, absent], SHELF)).toEqual({
      lines: [],
      leftOut: [
        { label: "Boules", quantity: "42 pièces", note: "14 de chaque", reason: "free" },
        { label: "Croissant", quantity: "12 pièces", note: null, reason: "off_shelf" },
      ],
    });
  });

  it("🔴 un produit qui a changé d'unité de vente reste dehors : 3 pièces ne sont pas 3 grammes", () => {
    const { lines, leftOut } = supplyBasket([tomme("piece", 3)], SHELF);
    expect(lines).toEqual([]);
    expect(leftOut).toMatchObject([{ label: "Tomme", quantity: "3 pièces", reason: "off_shelf" }]);
  });

  it("additionne deux lignes du même produit, et garde leurs précisions", () => {
    const { lines } = supplyBasket(
      [line({ note: "tranchés" }), line({ quantity: 3 }), line({ quantity: 1, note: "nature" })],
      SHELF,
    );
    expect(lines).toMatchObject([{ quantity: 16, note: "tranchés ; nature" }]);
  });
});

describe("supplyOrderNote", () => {
  const BON = { eventName: "Réveillon", organizerName: "Restaurant", number: "BC-2026-0001" };
  const HEADLINE = "Réveillon — commandé par Restaurant";
  const REST = "… (suite sur le bon BC-2026-0001)";
  const LINES = [
    { label: "Boules de pain 70 g", note: "14 de chaque" },
    { label: "Croissant", note: null },
    { label: "Tomme", note: "en tranches" },
  ];
  const [BOULES, TOMME] = ["Boules de pain 70 g : 14 de chaque", "Tomme : en tranches"];

  it("sans précision, nomme l'événement et qui commande", () => {
    expect(supplyOrderNote(BON, [{ label: "Croissant", note: null }], 1000)).toBe(HEADLINE);
    expect(supplyOrderNote({ ...BON, organizerName: null }, [], 1000)).toBe("Réveillon");
  });

  it("ajoute une ligne par précision, dans l'ordre", () => {
    const whole = [HEADLINE, BOULES, TOMME].join("\n");
    expect(supplyOrderNote(BON, LINES, 1000)).toBe(whole);
    expect(supplyOrderNote(BON, LINES, whole.length)).toBe(whole);
  });

  it("🔴 déborde : les précisions entières qui tiennent, puis le renvoi au bon", () => {
    const long = [...LINES, { label: "Pain", note: "x".repeat(200) }];
    const cut = [HEADLINE, BOULES, TOMME, REST].join("\n");
    expect(supplyOrderNote(BON, long, cut.length)).toBe(cut);
    expect(supplyOrderNote(BON, long, cut.length - 1)).toBe([HEADLINE, BOULES, REST].join("\n"));
  });
});
