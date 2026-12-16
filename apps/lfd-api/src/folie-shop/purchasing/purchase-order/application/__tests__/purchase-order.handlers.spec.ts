import { addDays, instantToLocal } from "@lfd/contracts";

import {
  DiscontinuedSkuError,
  UnknownSkuError,
} from "../../../shared/domain/purchasing-shared-errors.js";
import { SupplierPack } from "../../../supplier-pack/domain/entities/supplier-pack.js";
import {
  SupplierPackArchivedError,
  SupplierPackNotFoundError,
} from "../../../supplier-pack/domain/errors/supplier-pack-errors.js";
import { SupplierArchivedError } from "../../../supplier/domain/errors/supplier-errors.js";
import { declaredSupplier } from "../../../supplier/domain/entities/__tests__/supplier-fixtures.js";
import {
  DestinationNotWarehouseError,
  InvalidEstimatedArrivalError,
  InvalidOrderQuantityError,
  InvalidSupplierOrderReferenceError,
  InvalidUnitPriceError,
  PackOfAnotherSupplierError,
  PurchaseOrderEmptyError,
  PurchaseOrderEndedError,
  PurchaseOrderNotPlacedError,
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
import {
  ChangeSupplierOrderReferenceCommand,
  ChangeSupplierOrderReferenceHandler,
} from "../change-supplier-order-reference.js";
import { ClosePurchaseOrderCommand, ClosePurchaseOrderHandler } from "../close-purchase-order.js";
import { PurchaseOrderDrafter } from "../purchase-order-drafter.js";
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
import { InMemoryVirtualKits } from "../../../../stock/channels/__tests__/in-memory-virtual-kits.js";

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
    new PurchaseOrderDrafter(w.orders, w.suppliers, w.numbering, w.journal, w.ids, w.clock),
    w.warehouses,
    w.seasons,
    w.uow,
    w.intents,
  );
const addPieces = (w: PurchasingWorld) =>
  new AddPieceLineHandler(w.orders, w.catalogue, w.journal, w.uow, w.ids, w.intents);
const addPacks = (w: PurchasingWorld) =>
  new AddPackLineHandler(w.orders, w.packs, w.catalogue, w.journal, w.uow, w.ids, w.intents);
const price = (w: PurchasingWorld) => new PricePurchaseOrderLineHandler(w.orders, w.journal, w.uow);
const place = (w: PurchasingWorld) =>
  new PlacePurchaseOrderHandler(
    w.orders,
    w.suppliers,
    w.journal,
    w.uow,
    w.clock,
    w.budget,
    new InMemoryVirtualKits(),
  );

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
    const cancel = new CancelPurchaseOrderHandler(w.orders, w.shipped, w.journal, w.uow);
    await cancel.execute(new CancelPurchaseOrderCommand(id));
    await cancel.execute(new CancelPurchaseOrderCommand(id));
    expect(w.orders.rows.get(id)?.status).toBe("cancelled");
    expect(w.journal.types().filter((type) => type.endsWith(".cancelled"))).toHaveLength(1);
  });
});

const changeReference = (w: PurchasingWorld) =>
  new ChangeSupplierOrderReferenceHandler(w.orders, w.journal, w.uow);
const changeArrival = (w: PurchasingWorld) =>
  new ChangeEstimatedArrivalHandler(w.orders, w.journal, w.uow);
const close = (w: PurchasingWorld) => new ClosePurchaseOrderHandler(w.orders, w.journal, w.uow);

/**
 * Annule par l'agrégat, hors du geste : l'annulation d'une commande passée a son
 * propre test (elle lit les conteneurs) ; ici elle ne fait que préparer l'état.
 */
async function cancelled(w: PurchasingWorld, id: string): Promise<void> {
  const order = await w.orders.load(id);
  if (order === null) throw new Error("commande semée");
  order.cancel();
  await w.orders.save(order);
}

async function placed(w: PurchasingWorld): Promise<string> {
  const id = await drafted(w);
  const lineId = await withMugs(w, id);
  await price(w).execute(new PricePurchaseOrderLineCommand(id, lineId, 450));
  await place(w).execute(new PlacePurchaseOrderCommand(id));
  return id;
}

/** Fige ce que le refus ne doit pas toucher : la commande rangée, et le journal. */
function untouched(w: PurchasingWorld, id: string) {
  const row = w.orders.rows.get(id);
  const saves = w.orders.saves;
  const facts = w.journal.facts.length;
  return () => {
    expect(w.orders.rows.get(id)).toEqual(row);
    expect(w.orders.saves).toBe(saves);
    expect(w.journal.facts).toHaveLength(facts);
  };
}

/**
 * Le jour de la commande est celui de PARIS : à 23 h 30 UTC le 31 décembre,
 * il est déjà minuit et demi le 1er janvier à Paris. L'instant est la
 * fixture, il n'est comparé à aucune horloge.
 */
describe("l'année de la référence est celle de Paris", () => {
  const lastMinutesOfYearUtc = Date.UTC(2099, 11, 31, 23, 30);

  it("numérote dans l'année qui commence à Paris, et estime depuis le jour de Paris", async () => {
    const w = world();
    w.clock.set(new Date(lastMinutesOfYearUtc));
    const id = await drafted(w);
    expect(w.orders.rows.get(id)).toMatchObject({
      reference: "PO-2100-0001",
      estimatedArrivalOn: addDays("2100-01-01", 70),
    });
    expect(w.numbering.lasts.get(2100)).toBe(1);
    expect(w.numbering.lasts.has(2099)).toBe(false);
  });

  it("reste dans l'année qui finit quand Paris n'a pas encore minuit", async () => {
    const w = world();
    w.clock.set(new Date(lastMinutesOfYearUtc - 60 * 60 * 1000));
    const id = await drafted(w);
    expect(w.orders.rows.get(id)?.reference).toBe("PO-2099-0001");
  });

  it("recommence à 0001 à chaque année, sans toucher le compteur de l'autre", async () => {
    const w = world();
    w.clock.set(new Date(lastMinutesOfYearUtc - 60 * 60 * 1000));
    await drafted(w, "k1");
    await drafted(w, "k2");
    w.clock.set(new Date(lastMinutesOfYearUtc));
    const first = await drafted(w, "k3");
    expect(w.orders.rows.get(first)?.reference).toBe("PO-2100-0001");
    expect(w.numbering.lasts.get(2099)).toBe(2);
  });
});

describe("DraftPurchaseOrderHandler, les refus et les valeurs données", () => {
  it("refuse un fournisseur archivé, sans écrire ni tracer", async () => {
    const w = world();
    const archived = declaredSupplier("sup-1");
    archived.archive([], [], []);
    w.suppliers.seed(archived);
    await expect(drafted(w)).rejects.toBeInstanceOf(SupplierArchivedError);
    expect(w.orders.rows.size).toBe(0);
    expect(w.journal.types()).toEqual([]);
  });

  it("rend 404 pour un fournisseur inconnu", async () => {
    const w = world();
    await expect(
      draft(w).execute(new DraftPurchaseOrderCommand({ ...PAYLOAD, supplierId: "zzz" }, "s", "k1")),
    ).rejects.toThrow(/zzz/);
    expect(w.orders.rows.size).toBe(0);
  });

  it("prend la date donnée plutôt que l'estimation, et refuse une date impossible", async () => {
    const w = world();
    const id = await draft(w).execute(
      new DraftPurchaseOrderCommand(
        { ...PAYLOAD, estimatedArrivalOn: addDays(TODAY, 5) },
        "s",
        "k1",
      ),
    );
    expect(w.orders.rows.get(id)?.estimatedArrivalOn).toBe(addDays(TODAY, 5));
    await expect(
      draft(w).execute(
        new DraftPurchaseOrderCommand({ ...PAYLOAD, estimatedArrivalOn: "2000-02-31" }, "s", "k2"),
      ),
    ).rejects.toBeInstanceOf(InvalidEstimatedArrivalError);
    expect(w.orders.rows.size).toBe(1);
  });

  it("garde la référence du fournisseur nettoyée, et refuse celle de 65 caractères", async () => {
    const w = world();
    const id = await draft(w).execute(
      new DraftPurchaseOrderCommand({ ...PAYLOAD, supplierReference: " SO-9 " }, "s", "k1"),
    );
    expect(w.orders.rows.get(id)?.supplierReference).toBe("SO-9");
    await expect(
      draft(w).execute(
        new DraftPurchaseOrderCommand({ ...PAYLOAD, supplierReference: "x".repeat(65) }, "s", "k2"),
      ),
    ).rejects.toBeInstanceOf(InvalidSupplierOrderReferenceError);
  });
});

describe("AddPieceLineHandler et AddPackLineHandler, les refus", () => {
  it("lit au catalogue le SKU nettoyé, et range le SKU nettoyé", async () => {
    const w = world();
    const id = await drafted(w);
    await addPieces(w).execute(new AddPieceLineCommand(id, " MUG ", 3, "s", "k1"));
    expect(w.catalogue.asked).toEqual([["MUG"]]);
    expect(w.orders.rows.get(id)?.lines[0]?.items[0]?.sku).toBe("MUG");
  });

  it("refuse un SKU arrêté ou inconnu : ni ligne, ni trace", async () => {
    const w = world();
    w.catalogue.discontinued.add("OLD");
    const id = await drafted(w);
    const intact = untouched(w, id);
    await expect(
      addPieces(w).execute(new AddPieceLineCommand(id, "OLD", 1, "s", "k1")),
    ).rejects.toBeInstanceOf(DiscontinuedSkuError);
    await expect(
      addPieces(w).execute(new AddPieceLineCommand(id, "NOPE", 1, "s", "k2")),
    ).rejects.toBeInstanceOf(UnknownSkuError);
    intact();
  });

  it("refuse une quantité hors borne : 0 et 100 001", async () => {
    const w = world();
    const id = await drafted(w);
    const intact = untouched(w, id);
    for (const pieces of [0, 100_001]) {
      await expect(
        addPieces(w).execute(new AddPieceLineCommand(id, "MUG", pieces, "s", `k${pieces}`)),
      ).rejects.toBeInstanceOf(InvalidOrderQuantityError);
    }
    intact();
  });

  it("le double clic sur « ajouter » ne pose qu'une ligne", async () => {
    const w = world();
    const id = await drafted(w);
    const command = new AddPieceLineCommand(id, "MUG", 6, "staff-1", "k-same");
    const first = await addPieces(w).execute(command);
    expect(await addPieces(w).execute(command)).toBe(first);
    expect(w.orders.rows.get(id)?.lines).toHaveLength(1);
    expect(w.journal.types().filter((type) => type.endsWith(".line_added"))).toHaveLength(1);
  });

  async function packOf(
    w: PurchasingWorld,
    supplierId = "sup-1",
    archive = false,
  ): Promise<string> {
    w.catalogue.active.add("TEE-S");
    const supplier =
      supplierId === "sup-1" ? declaredSupplier() : declaredSupplier(supplierId, { name: "Autre" });
    const pack = SupplierPack.declare({
      id: "pk-x",
      supplier,
      reference: "UNI",
      barcode: null,
      lines: [{ sku: "TEE-S", pieces: 4 }],
      standings: new Map([["TEE-S", { active: true }]]),
    });
    if (archive) pack.archive();
    await w.packs.save(pack);
    return pack.id;
  }

  it("rend 404 pour un carton inconnu", async () => {
    const w = world();
    const id = await drafted(w);
    await expect(
      addPacks(w).execute(new AddPackLineCommand(id, "nope", 1, "s", "k1")),
    ).rejects.toBeInstanceOf(SupplierPackNotFoundError);
  });

  it("refuse le carton d'un autre fournisseur : ni ligne, ni trace", async () => {
    const w = world();
    const packId = await packOf(w, "sup-2");
    const id = await drafted(w);
    const intact = untouched(w, id);
    await expect(
      addPacks(w).execute(new AddPackLineCommand(id, packId, 1, "s", "k1")),
    ).rejects.toBeInstanceOf(PackOfAnotherSupplierError);
    intact();
  });

  it("refuse un carton archivé : ni ligne, ni trace", async () => {
    const w = world();
    const packId = await packOf(w, "sup-1", true);
    const id = await drafted(w);
    const intact = untouched(w, id);
    await expect(
      addPacks(w).execute(new AddPackLineCommand(id, packId, 1, "s", "k1")),
    ).rejects.toBeInstanceOf(SupplierPackArchivedError);
    intact();
  });

  it("refuse un carton dont un SKU est arrêté depuis, et relit le catalogue à chaque ajout", async () => {
    const w = world();
    const packId = await packOf(w);
    const id = await drafted(w);
    await addPacks(w).execute(new AddPackLineCommand(id, packId, 1, "s", "k1"));
    w.catalogue.active.delete("TEE-S");
    w.catalogue.discontinued.add("TEE-S");
    const intact = untouched(w, id);
    await expect(
      addPacks(w).execute(new AddPackLineCommand(id, packId, 1, "s", "k2")),
    ).rejects.toBeInstanceOf(DiscontinuedSkuError);
    intact();
    expect(w.catalogue.asked).toEqual([["TEE-S"], ["TEE-S"]]);
  });

  it("garde en pièces ce que la commande a développé, et journalise le carton sans prix", async () => {
    const w = world();
    const packId = await packOf(w);
    const id = await drafted(w);
    await addPacks(w).execute(new AddPackLineCommand(id, packId, 3, "s", "k1"));
    expect(w.orders.rows.get(id)?.lines[0]).toMatchObject({
      packId,
      packCount: 3,
      unitPriceMinor: null,
      items: [{ sku: "TEE-S", pieces: 12 }],
    });
    expect(w.journal.facts[1]?.payload).toEqual({
      subjectLabel: `PO-${YEAR}-0001`,
      lineId: w.orders.rows.get(id)?.lines[0]?.id,
      packId,
      packCount: 3,
      items: [{ sku: "TEE-S", pieces: 12 }],
    });
  });
});

describe("les lignes se figent avec la commande passée", () => {
  it("refuse de retirer ou de chiffrer une ligne d'une commande passée, sans rien écrire", async () => {
    const w = world();
    const id = await placed(w);
    const lineId = w.orders.rows.get(id)?.lines[0]?.id ?? "";
    const intact = untouched(w, id);
    await expect(
      new RemovePurchaseOrderLineHandler(w.orders, w.journal, w.uow).execute(
        new RemovePurchaseOrderLineCommand(id, lineId),
      ),
    ).rejects.toBeInstanceOf(PurchaseOrderNotDraftError);
    await expect(
      price(w).execute(new PricePurchaseOrderLineCommand(id, lineId, 1)),
    ).rejects.toBeInstanceOf(PurchaseOrderNotDraftError);
    intact();
  });

  it("refuse un prix négatif, fractionnaire ou au-delà du maximum : rien n'est écrit", async () => {
    const w = world();
    const id = await drafted(w);
    const lineId = await withMugs(w, id);
    const intact = untouched(w, id);
    for (const bad of [-1, 4.5, 100_000_001]) {
      await expect(
        price(w).execute(new PricePurchaseOrderLineCommand(id, lineId, bad)),
      ).rejects.toBeInstanceOf(InvalidUnitPriceError);
    }
    intact();
  });

  it("pose un prix à zéro, et le repose à un autre prix en le traçant à chaque changement", async () => {
    const w = world();
    const id = await drafted(w);
    const lineId = await withMugs(w, id);
    await price(w).execute(new PricePurchaseOrderLineCommand(id, lineId, 0));
    await price(w).execute(new PricePurchaseOrderLineCommand(id, lineId, 0));
    await price(w).execute(new PricePurchaseOrderLineCommand(id, lineId, 5));
    expect(w.orders.rows.get(id)?.lines[0]?.unitPriceMinor).toBe(5);
    expect(w.journal.types().filter((type) => type.endsWith(".line_priced"))).toHaveLength(2);
  });
});

describe("passer, annuler, solder : les refus ne laissent aucune trace", () => {
  it("refuse de passer une commande vide", async () => {
    const w = world();
    const id = await drafted(w);
    const intact = untouched(w, id);
    await expect(place(w).execute(new PlacePurchaseOrderCommand(id))).rejects.toBeInstanceOf(
      PurchaseOrderEmptyError,
    );
    intact();
  });

  it("passe une seule fois : un second passage n'écrit ni ne trace", async () => {
    const w = world();
    const id = await placed(w);
    const intact = untouched(w, id);
    await place(w).execute(new PlacePurchaseOrderCommand(id));
    intact();
    expect(w.journal.types().filter((type) => type.endsWith(".placed"))).toHaveLength(1);
  });

  it("refuse de passer une commande annulée", async () => {
    const w = world();
    const id = await drafted(w);
    await cancelled(w, id);
    const intact = untouched(w, id);
    await expect(place(w).execute(new PlacePurchaseOrderCommand(id))).rejects.toBeInstanceOf(
      PurchaseOrderEndedError,
    );
    intact();
  });

  it("ne solde plus une commande passée puis annulée", async () => {
    const w = world();
    const id = await placed(w);
    await cancelled(w, id);
    const intact = untouched(w, id);
    await expect(close(w).execute(new ClosePurchaseOrderCommand(id))).rejects.toBeInstanceOf(
      PurchaseOrderEndedError,
    );
    intact();
  });

  it("ne solde pas un brouillon", async () => {
    const w = world();
    const id = await drafted(w);
    const intact = untouched(w, id);
    await expect(close(w).execute(new ClosePurchaseOrderCommand(id))).rejects.toBeInstanceOf(
      PurchaseOrderNotPlacedError,
    );
    intact();
  });

  it("solde une fois : le second solde ne trace rien", async () => {
    const w = world();
    const id = await placed(w);
    await close(w).execute(new ClosePurchaseOrderCommand(id));
    const intact = untouched(w, id);
    await close(w).execute(new ClosePurchaseOrderCommand(id));
    intact();
  });

  it("rend 404 pour une commande inconnue, à passer, solder", async () => {
    const w = world();
    for (const run of [
      () => place(w).execute(new PlacePurchaseOrderCommand("x")),
      () => close(w).execute(new ClosePurchaseOrderCommand("x")),
    ]) {
      await expect(run()).rejects.toBeInstanceOf(PurchaseOrderNotFoundError);
    }
  });
});

describe("la date estimée et la référence du fournisseur, reposées", () => {
  it("ne trace pas une date reposée à l'identique, et trace de→vers quand elle change", async () => {
    const w = world();
    const id = await drafted(w);
    const intact = untouched(w, id);
    await changeArrival(w).execute(new ChangeEstimatedArrivalCommand(id, addDays(TODAY, 70)));
    intact();
    await changeArrival(w).execute(new ChangeEstimatedArrivalCommand(id, addDays(TODAY, 71)));
    expect(w.journal.facts.at(-1)?.payload).toMatchObject({
      from: addDays(TODAY, 70),
      to: addDays(TODAY, 71),
    });
  });

  it("refuse une date impossible, puis celle d'une commande annulée", async () => {
    const w = world();
    const id = await drafted(w);
    const intact = untouched(w, id);
    await expect(
      changeArrival(w).execute(new ChangeEstimatedArrivalCommand(id, "2000-02-31")),
    ).rejects.toBeInstanceOf(InvalidEstimatedArrivalError);
    intact();
    await cancelled(w, id);
    const afterCancel = untouched(w, id);
    await expect(
      changeArrival(w).execute(new ChangeEstimatedArrivalCommand(id, addDays(TODAY, 1))),
    ).rejects.toBeInstanceOf(PurchaseOrderEndedError);
    afterCancel();
  });

  // Trois états : aucune référence, effacée, une valeur — et « reposer l'absence » n'est pas un fait.
  it("pose, corrige, efface la référence fournisseur ; reposer l'absence ne trace rien", async () => {
    const w = world();
    const id = await drafted(w);
    const intact = untouched(w, id);
    await changeReference(w).execute(new ChangeSupplierOrderReferenceCommand(id, null));
    await changeReference(w).execute(new ChangeSupplierOrderReferenceCommand(id, "   "));
    intact();
    await changeReference(w).execute(new ChangeSupplierOrderReferenceCommand(id, " SO-1 "));
    await changeReference(w).execute(new ChangeSupplierOrderReferenceCommand(id, "SO-1"));
    await changeReference(w).execute(new ChangeSupplierOrderReferenceCommand(id, ""));
    expect(w.orders.rows.get(id)?.supplierReference).toBeNull();
    expect(
      w.journal.facts
        .filter((fact) => fact.type.endsWith(".supplier_reference_changed"))
        .map((fact) => fact.payload),
    ).toEqual([
      { subjectLabel: `PO-${YEAR}-0001`, from: null, to: "SO-1" },
      { subjectLabel: `PO-${YEAR}-0001`, from: "SO-1", to: null },
    ]);
  });

  it("refuse une référence de 65 caractères, et garde l'ancienne", async () => {
    const w = world();
    const id = await drafted(w);
    const intact = untouched(w, id);
    await expect(
      changeReference(w).execute(new ChangeSupplierOrderReferenceCommand(id, "x".repeat(65))),
    ).rejects.toBeInstanceOf(InvalidSupplierOrderReferenceError);
    intact();
  });
});
