import { addDays, instantToLocal } from "@lfd/contracts";

import { SupplierPack } from "../../../supplier-pack/domain/entities/supplier-pack.js";
import { declaredSupplier } from "../../../supplier/domain/entities/__tests__/supplier-fixtures.js";
import {
  DestinationNotWarehouseError,
  PurchaseOrderNotDraftError,
  PurchaseOrderNotFoundError,
  PurchaseOrderUnpricedError,
} from "../../domain/errors/purchase-order-errors.js";
import { AddPackLineCommand, AddPackLineHandler } from "../add-pack-line.js";
import { AddPieceLineCommand, AddPieceLineHandler } from "../add-piece-line.js";
import {
  CancelPurchaseOrderCommand,
  CancelPurchaseOrderHandler,
} from "../cancel-purchase-order.js";
import {
  ChangeEstimatedArrivalCommand,
  ChangeEstimatedArrivalHandler,
} from "../change-estimated-arrival.js";
import { ClosePurchaseOrderCommand, ClosePurchaseOrderHandler } from "../close-purchase-order.js";
import {
  DraftPurchaseOrderCommand,
  DraftPurchaseOrderHandler,
  type DraftPurchaseOrderPayload,
} from "../draft-purchase-order.js";
import { PlacePurchaseOrderCommand, PlacePurchaseOrderHandler } from "../place-purchase-order.js";
import {
  PricePurchaseOrderLineCommand,
  PricePurchaseOrderLineHandler,
} from "../price-purchase-order-line.js";
import {
  RemovePurchaseOrderLineCommand,
  RemovePurchaseOrderLineHandler,
} from "../remove-purchase-order-line.js";
import { NOW, purchasingWorld, type PurchasingWorld } from "./purchasing-doubles.js";

const TODAY = instantToLocal(NOW).day;
const YEAR = Number(TODAY.slice(0, 4));

const PAYLOAD: DraftPurchaseOrderPayload = {
  supplierId: "sup-1",
  destinationLocationId: "wh-1",
  estimatedArrivalOn: null,
  supplierReference: null,
};

const draft = (w: PurchasingWorld) =>
  new DraftPurchaseOrderHandler(
    w.orders,
    w.suppliers,
    w.warehouses,
    w.numbering,
    w.journal,
    w.uow,
    w.ids,
    w.clock,
    w.intents,
  );
const addPieces = (w: PurchasingWorld) =>
  new AddPieceLineHandler(w.orders, w.catalogue, w.journal, w.uow, w.ids, w.intents);
const addPacks = (w: PurchasingWorld) =>
  new AddPackLineHandler(w.orders, w.packs, w.catalogue, w.journal, w.uow, w.ids, w.intents);
const price = (w: PurchasingWorld) => new PricePurchaseOrderLineHandler(w.orders, w.journal, w.uow);
const place = (w: PurchasingWorld) =>
  new PlacePurchaseOrderHandler(w.orders, w.suppliers, w.journal, w.uow, w.clock);

function world(): PurchasingWorld {
  const w = purchasingWorld();
  w.suppliers.seed(declaredSupplier());
  w.warehouses.names.set("wh-1", "Entrepôt de Lyon");
  w.catalogue.active.add("MUG");
  return w;
}

async function drafted(w: PurchasingWorld, key = "k-draft"): Promise<string> {
  return draft(w).execute(new DraftPurchaseOrderCommand(PAYLOAD, "staff-1", key));
}

async function withMugs(w: PurchasingWorld, orderId: string, pieces = 24): Promise<string> {
  return addPieces(w).execute(
    new AddPieceLineCommand(orderId, "MUG", pieces, "staff-1", `k-${pieces}`),
  );
}

describe("DraftPurchaseOrderHandler", () => {
  it("numérote dans l'année de Paris, estime l'arrivée, et journalise sans prix", async () => {
    const w = world();
    const first = await drafted(w, "k1");
    const second = await drafted(w, "k2");
    expect(w.orders.rows.get(first)).toMatchObject({
      reference: `PO-${YEAR}-0001`,
      currencyCode: "USD",
      estimatedArrivalOn: addDays(TODAY, 70),
      draftedAt: NOW,
    });
    expect(w.orders.rows.get(second)?.reference).toBe(`PO-${YEAR}-0002`);
    expect(w.journal.facts[0]).toMatchObject({
      type: "folie_shop_purchase_order.drafted",
      payload: {
        subjectLabel: `PO-${YEAR}-0001`,
        destinationId: "wh-1",
        supplier: "Atelier Ningbo",
      },
    });
  });

  it("le double clic ne commence qu'une commande, et ne consomme qu'un numéro", async () => {
    const w = world();
    expect(await drafted(w, "k1")).toBe(await drafted(w, "k1"));
    expect(w.numbering.lasts.get(YEAR)).toBe(1);
  });

  it("refuse une destination qui n'est pas un entrepôt en service", async () => {
    const w = world();
    await expect(
      draft(w).execute(
        new DraftPurchaseOrderCommand({ ...PAYLOAD, destinationLocationId: "shop-1" }, "s", "k1"),
      ),
    ).rejects.toThrow(DestinationNotWarehouseError);
    expect(w.orders.rows.size).toBe(0);
  });
});

describe("les lignes", () => {
  it("ajoute une ligne en pièces, puis une en cartons développée par SKU", async () => {
    const w = world();
    ["TEE-S", "TEE-M"].forEach((sku) => w.catalogue.active.add(sku));
    const supplier = w.suppliers.rows.get("sup-1");
    if (supplier === undefined) throw new Error("fournisseur semé");
    const pack = SupplierPack.declare({
      id: "pk-1",
      supplier: declaredSupplier(),
      reference: "ASSORT",
      barcode: null,
      lines: [
        { sku: "TEE-S", pieces: 1 },
        { sku: "TEE-M", pieces: 2 },
      ],
      standings: new Map([
        ["TEE-S", { active: true }],
        ["TEE-M", { active: true }],
      ]),
    });
    await w.packs.save(pack);
    const id = await drafted(w);
    await withMugs(w, id);
    await addPacks(w).execute(new AddPackLineCommand(id, "pk-1", 4, "staff-1", "k-pack"));
    const order = w.orders.rows.get(id);
    expect(order?.lines.map((line) => line.items.map((item) => [item.sku, item.pieces]))).toEqual([
      [["MUG", 24]],
      [
        ["TEE-S", 4],
        ["TEE-M", 8],
      ],
    ]);
    expect(w.journal.types()).toEqual([
      "folie_shop_purchase_order.drafted",
      "folie_shop_purchase_order.line_added",
      "folie_shop_purchase_order.line_added",
    ]);
  });

  it("retire une ligne de brouillon", async () => {
    const w = world();
    const id = await drafted(w);
    const lineId = await withMugs(w, id);
    await new RemovePurchaseOrderLineHandler(w.orders, w.journal, w.uow).execute(
      new RemovePurchaseOrderLineCommand(id, lineId),
    );
    expect(w.orders.rows.get(id)?.lines).toEqual([]);
  });

  it("le prix posé ne s'écrit pas au journal, et le même prix ne s'écrit pas deux fois", async () => {
    const w = world();
    const id = await drafted(w);
    const lineId = await withMugs(w, id);
    await price(w).execute(new PricePurchaseOrderLineCommand(id, lineId, 450));
    await price(w).execute(new PricePurchaseOrderLineCommand(id, lineId, 450));
    const priced = w.journal.facts.filter(
      (fact) => fact.type === "folie_shop_purchase_order.line_priced",
    );
    expect(priced).toHaveLength(1);
    expect(priced[0]?.payload).toEqual({ subjectLabel: `PO-${YEAR}-0001`, lineId });
    expect(w.orders.rows.get(id)?.lines[0]?.unitPriceMinor).toBe(450);
  });

  it("rend 404 pour une commande inconnue", async () => {
    await expect(
      addPieces(world()).execute(new AddPieceLineCommand("x", "MUG", 1, "s", "k")),
    ).rejects.toThrow(PurchaseOrderNotFoundError);
  });
});

describe("le cycle de la commande", () => {
  it("ne passe pas une commande dont une ligne n'a pas de prix", async () => {
    const w = world();
    const id = await drafted(w);
    await withMugs(w, id);
    await expect(place(w).execute(new PlacePurchaseOrderCommand(id))).rejects.toThrow(
      PurchaseOrderUnpricedError,
    );
  });

  it("passe, fige les lignes, corrige la date, puis solde", async () => {
    const w = world();
    const id = await drafted(w);
    const lineId = await withMugs(w, id);
    await price(w).execute(new PricePurchaseOrderLineCommand(id, lineId, 450));
    await place(w).execute(new PlacePurchaseOrderCommand(id));
    await place(w).execute(new PlacePurchaseOrderCommand(id));
    expect(w.orders.rows.get(id)).toMatchObject({ status: "placed", placedAt: NOW });
    await expect(withMugs(w, id, 6)).rejects.toThrow(PurchaseOrderNotDraftError);
    await new ChangeEstimatedArrivalHandler(w.orders, w.journal, w.uow).execute(
      new ChangeEstimatedArrivalCommand(id, addDays(TODAY, 100)),
    );
    await new ClosePurchaseOrderHandler(w.orders, w.journal, w.uow).execute(
      new ClosePurchaseOrderCommand(id),
    );
    expect(w.journal.facts.slice(3).map((fact) => [fact.type, fact.payload])).toEqual([
      [
        "folie_shop_purchase_order.placed",
        {
          subjectLabel: `PO-${YEAR}-0001`,
          supplierId: "sup-1",
          supplier: "Atelier Ningbo",
          pieces: 24,
        },
      ],
      [
        "folie_shop_purchase_order.estimated_arrival_changed",
        { subjectLabel: `PO-${YEAR}-0001`, from: addDays(TODAY, 70), to: addDays(TODAY, 100) },
      ],
      ["folie_shop_purchase_order.closed", { subjectLabel: `PO-${YEAR}-0001` }],
    ]);
  });

  it("annule une commande passée, une seule fois", async () => {
    const w = world();
    const id = await drafted(w);
    const cancel = new CancelPurchaseOrderHandler(w.orders, w.journal, w.uow);
    await cancel.execute(new CancelPurchaseOrderCommand(id));
    await cancel.execute(new CancelPurchaseOrderCommand(id));
    expect(w.orders.rows.get(id)?.status).toBe("cancelled");
    expect(w.journal.types().filter((type) => type.endsWith(".cancelled"))).toHaveLength(1);
  });
});
