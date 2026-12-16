import { addDays } from "@lfd/contracts";

import {
  DiscontinuedSkuError,
  UnknownSkuError,
} from "../../../../shared/domain/purchasing-shared-errors.js";
import { SupplierPackArchivedError } from "../../../../supplier-pack/domain/errors/supplier-pack-errors.js";
import { declaredSupplier } from "../../../../supplier/domain/entities/__tests__/supplier-fixtures.js";
import { SupplierArchivedError } from "../../../../supplier/domain/errors/supplier-errors.js";
import {
  DestinationNotWarehouseError,
  InvalidEstimatedArrivalError,
  InvalidOrderQuantityError,
  InvalidSupplierOrderReferenceError,
  InvalidUnitPriceError,
  PackOfAnotherSupplierError,
  PurchaseOrderEmptyError,
  PurchaseOrderEndedError,
  PurchaseOrderLineNotFoundError,
  PurchaseOrderNotDraftError,
  PurchaseOrderNotPlacedError,
  PurchaseOrderTooLongError,
  PurchaseOrderUnpricedError,
} from "../../errors/purchase-order-errors.js";
import { SupplierPack } from "../../../../supplier-pack/domain/entities/supplier-pack.js";
import { PurchaseOrder } from "../purchase-order.js";
import { UNIT_PRICE_MAX } from "../purchase-order-line.js";
import {
  assortment,
  DRAFTED_AT,
  draftOrder,
  itemIds,
  STANDINGS,
  TODAY,
} from "./purchase-order-fixtures.js";

function withPieceLine(order: PurchaseOrder, lineId = "l1", sku = "MUG", pieces = 10) {
  return order.addPieceLine({ lineId, itemId: `${lineId}-it`, sku, pieces, standings: STANDINGS });
}

describe("PurchaseOrder.draft", () => {
  it("copie la devise du fournisseur, et estime l'arrivée au jour plus ses délais", () => {
    const order = draftOrder();
    expect(order.toPersistence()).toMatchObject({
      currencyCode: "USD",
      status: "draft",
      estimatedArrivalOn: addDays(TODAY, 70),
      placedAt: null,
      lines: [],
    });
  });

  it("prend la date donnée plutôt que l'estimation", () => {
    expect(draftOrder({ estimatedArrivalOn: addDays(TODAY, 3) }).estimatedArrivalOn).toBe(
      addDays(TODAY, 3),
    );
  });

  it("refuse une destination qui n'est pas un entrepôt en service", () => {
    expect(() => draftOrder({ destination: { id: "shop-1", name: null } })).toThrow(
      DestinationNotWarehouseError,
    );
  });

  it("refuse un fournisseur archivé", () => {
    const supplier = declaredSupplier();
    supplier.archive([], [], []);
    expect(() => draftOrder({ supplier })).toThrow(SupplierArchivedError);
  });

  it.each(["2000-02-31", "01/02/2000", "demain"])("refuse la date « %s »", (day) => {
    expect(() => draftOrder({ estimatedArrivalOn: day })).toThrow(InvalidEstimatedArrivalError);
  });
});

describe("les lignes d'un brouillon", () => {
  it("ajoute une ligne en pièces, au rang suivant", () => {
    const order = draftOrder();
    withPieceLine(order, "l1");
    const second = withPieceLine(order, "l2", "TEE-S", 4);
    expect(second).toMatchObject({ position: 2, packId: null, unitPriceMinor: null });
    expect(order.pieces).toBe(14);
  });

  it("développe une ligne en cartons en pièces par SKU", () => {
    const order = draftOrder();
    const line = order.addPackLine({
      lineId: "l1",
      nextItemId: itemIds(),
      pack: assortment(),
      packCount: 3,
      standings: STANDINGS,
    });
    expect(line.items).toEqual([
      { id: "it-1", sku: "TEE-S", pieces: 3 },
      { id: "it-2", sku: "TEE-M", pieces: 6 },
      { id: "it-3", sku: "TEE-L", pieces: 6 },
    ]);
    expect(line).toMatchObject({ packId: "pk-1", packCount: 3 });
  });

  it("refuse le carton d'un autre fournisseur, ou archivé", () => {
    const order = draftOrder();
    const foreign = assortment(declaredSupplier("sup-2"), "pk-2");
    const input = { lineId: "l1", nextItemId: itemIds(), packCount: 1, standings: STANDINGS };
    expect(() => order.addPackLine({ ...input, pack: foreign })).toThrow(
      PackOfAnotherSupplierError,
    );
    const archived = assortment();
    archived.archive();
    expect(() => order.addPackLine({ ...input, pack: archived })).toThrow(
      SupplierPackArchivedError,
    );
  });

  it("refuse un carton dont un SKU a été arrêté depuis", () => {
    const order = draftOrder();
    const standings = new Map([...STANDINGS, ["TEE-M", { active: false }]]);
    expect(() =>
      order.addPackLine({
        lineId: "l1",
        nextItemId: itemIds(),
        pack: assortment(),
        packCount: 1,
        standings,
      }),
    ).toThrow(DiscontinuedSkuError);
  });

  it.each([0, -2, 2.5, 100_001])("refuse une quantité de %s pièces", (pieces) => {
    expect(() => withPieceLine(draftOrder(), "l1", "MUG", pieces)).toThrow(
      InvalidOrderQuantityError,
    );
  });

  it("retire une ligne, et refuse une ligne inconnue", () => {
    const order = draftOrder();
    withPieceLine(order, "l1");
    order.removeLine("l1");
    expect(order.lines).toEqual([]);
    expect(() => order.removeLine("l1")).toThrow(PurchaseOrderLineNotFoundError);
  });

  it("pose un prix une fois, et refuse un prix négatif ou fractionnaire", () => {
    const order = draftOrder();
    withPieceLine(order, "l1");
    expect(order.priceLine("l1", 450)).toBe(true);
    expect(order.priceLine("l1", 450)).toBe(false);
    expect(() => order.priceLine("l1", -1)).toThrow(InvalidUnitPriceError);
    expect(() => order.priceLine("l1", 4.5)).toThrow(InvalidUnitPriceError);
  });
});

describe("PurchaseOrder.place", () => {
  it("refuse une commande vide, puis une ligne sans prix", () => {
    const order = draftOrder();
    expect(() => order.place(DRAFTED_AT)).toThrow(PurchaseOrderEmptyError);
    withPieceLine(order, "l1");
    expect(() => order.place(DRAFTED_AT)).toThrow(PurchaseOrderUnpricedError);
  });

  it("passe une commande chiffrée, une fois, et fige ses lignes", () => {
    const order = draftOrder();
    withPieceLine(order, "l1");
    order.priceLine("l1", 0);
    expect(order.place(DRAFTED_AT)).toBe(true);
    expect(order.place(DRAFTED_AT)).toBe(false);
    expect(order.toPersistence()).toMatchObject({ status: "placed", placedAt: DRAFTED_AT });
    expect(() => withPieceLine(order, "l2")).toThrow(PurchaseOrderNotDraftError);
    expect(() => order.priceLine("l1", 10)).toThrow(PurchaseOrderNotDraftError);
    expect(() => order.removeLine("l1")).toThrow(PurchaseOrderNotDraftError);
  });

  it("garde la date et la référence fournisseur corrigeables une fois passée", () => {
    const order = draftOrder();
    withPieceLine(order, "l1");
    order.priceLine("l1", 100);
    order.place(DRAFTED_AT);
    expect(order.changeEstimatedArrival(addDays(TODAY, 90))).toBe(true);
    expect(order.changeEstimatedArrival(addDays(TODAY, 90))).toBe(false);
    expect(order.changeSupplierReference(" SO-778 ")).toBe(true);
    expect(order.supplierReference).toBe("SO-778");
    expect(order.changeSupplierReference("")).toBe(true);
    expect(order.supplierReference).toBeNull();
  });
});

describe("annuler et solder", () => {
  it("abandonne un brouillon ; ensuite rien ne change", () => {
    const order = draftOrder();
    expect(order.cancel()).toBe(true);
    expect(order.cancel()).toBe(false);
    expect(() => withPieceLine(order)).toThrow(PurchaseOrderEndedError);
    expect(() => order.changeEstimatedArrival(TODAY)).toThrow(PurchaseOrderEndedError);
    expect(() => order.close()).toThrow(PurchaseOrderEndedError);
  });

  it("ne solde pas un brouillon ; solde une commande passée, une fois", () => {
    const order = draftOrder();
    expect(() => order.close()).toThrow(PurchaseOrderNotPlacedError);
    withPieceLine(order, "l1");
    order.priceLine("l1", 100);
    order.place(DRAFTED_AT);
    expect(order.close()).toBe(true);
    expect(order.close()).toBe(false);
    expect(() => order.cancel()).toThrow(PurchaseOrderEndedError);
  });
});

describe("PurchaseOrder.rehydrate", () => {
  it("rend l'instantané qu'on lui donne", () => {
    const order = draftOrder();
    withPieceLine(order, "l1");
    const snapshot = order.toPersistence();
    expect(PurchaseOrder.rehydrate(snapshot).toPersistence()).toEqual(snapshot);
  });
});

describe("le jour estimé : jour de Paris du brouillon plus les délais", () => {
  // Le jour est fourni au brouillon (le handler le tire de l'instant à l'heure de
  // Paris) ; ici on n'éprouve que l'addition, aux frontières du calendrier.
  it("franchit le changement d'année", () => {
    const order = draftOrder({
      today: "2099-12-31",
      supplier: declaredSupplier("sup-1", { manufacturingLeadDays: 1, transitLeadDays: 0 }),
    });
    expect(order.estimatedArrivalOn).toBe("2100-01-01");
  });

  it("passe par le 29 février d'une année bissextile, et saute le 29 d'une année séculaire", () => {
    const oneDay = declaredSupplier("sup-1", { manufacturingLeadDays: 1, transitLeadDays: 0 });
    expect(draftOrder({ today: "2096-02-28", supplier: oneDay }).estimatedArrivalOn).toBe(
      "2096-02-29",
    );
    expect(draftOrder({ today: "2100-02-28", supplier: oneDay }).estimatedArrivalOn).toBe(
      "2100-03-01",
    );
  });

  it("estime le jour même quand le fournisseur n'a aucun délai", () => {
    const order = draftOrder({
      supplier: declaredSupplier("sup-1", { manufacturingLeadDays: 0, transitLeadDays: 0 }),
    });
    expect(order.estimatedArrivalOn).toBe(TODAY);
  });

  it("garde la date donnée même passée : la correction est à celui qui commande", () => {
    expect(draftOrder({ estimatedArrivalOn: addDays(TODAY, -5) }).estimatedArrivalOn).toBe(
      addDays(TODAY, -5),
    );
  });

  it("nettoie la date donnée, et refuse une date corrigée invalide sans rien changer", () => {
    expect(draftOrder({ estimatedArrivalOn: ` ${addDays(TODAY, 2)} ` }).estimatedArrivalOn).toBe(
      addDays(TODAY, 2),
    );
    const order = draftOrder();
    const before = order.estimatedArrivalOn;
    expect(() => order.changeEstimatedArrival("2000-13-01")).toThrow(InvalidEstimatedArrivalError);
    expect(order.estimatedArrivalOn).toBe(before);
  });
});

describe("la référence du fournisseur : rien déclaré, vide, une valeur", () => {
  it("lit null et le vide comme l'absence, et garde la valeur nettoyée", () => {
    expect(draftOrder({ supplierReference: null }).supplierReference).toBeNull();
    expect(draftOrder({ supplierReference: "" }).supplierReference).toBeNull();
    expect(draftOrder({ supplierReference: "   " }).supplierReference).toBeNull();
    expect(draftOrder({ supplierReference: " SO-1 " }).supplierReference).toBe("SO-1");
  });

  it("n'a rien à changer quand l'absence est reposée, quelle que soit sa forme", () => {
    const order = draftOrder();
    expect(order.changeSupplierReference(null)).toBe(false);
    expect(order.changeSupplierReference("  ")).toBe(false);
    expect(order.changeSupplierReference("SO-1")).toBe(true);
    expect(order.changeSupplierReference(" SO-1 ")).toBe(false);
  });

  it("accepte 64 caractères et refuse le 65e, au brouillon comme à la correction", () => {
    expect(draftOrder({ supplierReference: "s".repeat(64) }).supplierReference).toHaveLength(64);
    expect(() => draftOrder({ supplierReference: "s".repeat(65) })).toThrow(
      InvalidSupplierOrderReferenceError,
    );
    const order = draftOrder();
    expect(() => order.changeSupplierReference("s".repeat(65))).toThrow(
      InvalidSupplierOrderReferenceError,
    );
    expect(order.supplierReference).toBeNull();
  });
});

describe("les quantités d'une ligne, bornes incluses", () => {
  const onePack = (supplierPieces: number) =>
    SupplierPack.declare({
      id: "pk-big",
      supplier: declaredSupplier(),
      reference: "BIG",
      barcode: null,
      lines: [{ sku: "MUG", pieces: supplierPieces }],
      standings: STANDINGS,
    });
  const packInput = (pack: SupplierPack, packCount: number) => ({
    lineId: "l1",
    nextItemId: itemIds(),
    pack,
    packCount,
    standings: STANDINGS,
  });

  it("accepte exactement 100 000 pièces sur une ligne en pièces", () => {
    expect(withPieceLine(draftOrder(), "l1", "MUG", 100_000).items[0]?.pieces).toBe(100_000);
  });

  it("accepte 10 000 cartons de 10 pièces (100 000 pièces) et refuse le total d'un de plus", () => {
    const order = draftOrder();
    expect(order.addPackLine(packInput(onePack(10), 10_000)).items[0]?.pieces).toBe(100_000);
    expect(() => order.addPackLine(packInput(onePack(11), 10_000))).toThrow(
      InvalidOrderQuantityError,
    );
    expect(order.lines).toHaveLength(1);
  });

  it.each([0, -1, 1.5, 10_001, Number.NaN])("refuse %s cartons", (packCount) => {
    const order = draftOrder();
    expect(() => order.addPackLine(packInput(assortment(), packCount))).toThrow(
      InvalidOrderQuantityError,
    );
    expect(order.lines).toEqual([]);
  });

  it("refuse un SKU du carton inconnu du catalogue, sans rien ajouter", () => {
    const order = draftOrder();
    const standings = new Map([["TEE-S", { active: true }]]);
    expect(() => order.addPackLine({ ...packInput(assortment(), 1), standings })).toThrow(
      UnknownSkuError,
    );
    expect(order.lines).toEqual([]);
  });

  it("range le SKU nettoyé d'une ligne en pièces", () => {
    expect(withPieceLine(draftOrder(), "l1", " MUG ", 3).items[0]?.sku).toBe("MUG");
  });
});

describe("la longueur d'une commande et les rangs de ses lignes", () => {
  it("accepte 200 lignes, refuse la 201e, et n'en change aucune", () => {
    const order = draftOrder();
    for (let index = 1; index <= 200; index += 1) {
      withPieceLine(order, `l${index}`);
    }
    expect(() => withPieceLine(order, "l201")).toThrow(PurchaseOrderTooLongError);
    expect(order.lines).toHaveLength(200);
  });

  // `position` est unique par commande en base : un rang retiré ne se réattribue pas
  // à une ligne qui en porte un autre.
  it("ne donne jamais à une ligne neuve le rang d'une ligne restante", () => {
    const order = draftOrder();
    withPieceLine(order, "l1");
    withPieceLine(order, "l2");
    withPieceLine(order, "l3");
    order.removeLine("l2");
    const next = withPieceLine(order, "l4");
    expect(order.lines.map((line) => line.position)).toEqual([1, 3, 4]);
    expect(next.position).toBe(4);
  });

  it("retirer la dernière ligne ramène à une commande vide, qui ne se passe pas", () => {
    const order = draftOrder();
    withPieceLine(order, "l1");
    order.priceLine("l1", 100);
    order.removeLine("l1");
    expect(() => order.place(DRAFTED_AT)).toThrow(PurchaseOrderEmptyError);
  });
});

describe("le prix d'une ligne, par pièce, en unité mineure", () => {
  it("accepte zéro et le maximum, refuse le suivant, l'infini et NaN", () => {
    const order = draftOrder();
    withPieceLine(order, "l1");
    expect(order.priceLine("l1", 0)).toBe(true);
    expect(order.priceLine("l1", UNIT_PRICE_MAX)).toBe(true);
    for (const bad of [UNIT_PRICE_MAX + 1, Number.POSITIVE_INFINITY, Number.NaN]) {
      expect(() => order.priceLine("l1", bad)).toThrow(InvalidUnitPriceError);
    }
    expect(order.lines[0]?.unitPriceMinor).toBe(UNIT_PRICE_MAX);
  });

  // Zéro est un prix (un échantillon offert) ; null est l'absence de prix.
  it("compte les lignes SANS prix, et jamais celle à zéro, dans le refus de passer", () => {
    const order = draftOrder();
    withPieceLine(order, "l1");
    withPieceLine(order, "l2");
    withPieceLine(order, "l3");
    order.priceLine("l1", 0);
    expect(() => order.place(DRAFTED_AT)).toThrow(/2/);
    expect(() => order.place(DRAFTED_AT)).toThrow(PurchaseOrderUnpricedError);
    expect(order.toPersistence()).toMatchObject({ status: "draft", placedAt: null });
  });

  it("refuse un prix sur une ligne inconnue, et sur une commande annulée", () => {
    const order = draftOrder();
    withPieceLine(order, "l1");
    expect(() => order.priceLine("zzz", 10)).toThrow(PurchaseOrderLineNotFoundError);
    order.cancel();
    expect(() => order.priceLine("l1", 10)).toThrow(PurchaseOrderEndedError);
    expect(order.lines[0]?.unitPriceMinor).toBeNull();
  });
});

describe("les états terminaux ferment tout", () => {
  function placedOrder(): PurchaseOrder {
    const order = draftOrder();
    withPieceLine(order, "l1");
    order.priceLine("l1", 100);
    order.place(DRAFTED_AT);
    return order;
  }

  it("annule une commande passée, une seule fois, et elle ne se passe plus", () => {
    const order = placedOrder();
    expect(order.cancel()).toBe(true);
    expect(order.cancel()).toBe(false);
    expect(() => order.place(DRAFTED_AT)).toThrow(PurchaseOrderEndedError);
    expect(() => order.close()).toThrow(PurchaseOrderEndedError);
    expect(() => order.changeSupplierReference("X")).toThrow(PurchaseOrderEndedError);
  });

  it("refuse tout sur une commande soldée, y compris de repasser ou d'annuler", () => {
    const order = placedOrder();
    order.close();
    expect(() => order.place(DRAFTED_AT)).toThrow(PurchaseOrderEndedError);
    expect(() => order.cancel()).toThrow(PurchaseOrderEndedError);
    expect(() => order.changeEstimatedArrival(addDays(TODAY, 1))).toThrow(PurchaseOrderEndedError);
    expect(() => order.removeLine("l1")).toThrow(PurchaseOrderEndedError);
  });

  it("garde son état figé à la relecture : une commande passée relue refuse encore ses lignes", () => {
    const read = PurchaseOrder.rehydrate(placedOrder().toPersistence());
    expect(read.status).toBe("placed");
    expect(() => withPieceLine(read, "l2")).toThrow(PurchaseOrderNotDraftError);
    expect(() => read.priceLine("l1", 1)).toThrow(PurchaseOrderNotDraftError);
    expect(read.place(DRAFTED_AT)).toBe(false);
  });

  it("garde la date de passage d'origine quand on repasse la commande", () => {
    const order = placedOrder();
    order.place(new Date(DRAFTED_AT.getTime() + 86_400_000));
    expect(order.toPersistence().placedAt).toEqual(DRAFTED_AT);
  });

  it("refuse d'écrire une date estimée invalide sur une commande passée", () => {
    const order = placedOrder();
    expect(() => order.changeEstimatedArrival("2000-02-31")).toThrow(InvalidEstimatedArrivalError);
  });
});
