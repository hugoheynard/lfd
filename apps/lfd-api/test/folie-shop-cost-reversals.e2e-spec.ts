/**
 * E2E des **contre-passations** de la Folie Shop — un frais tardif ou une
 * facture fournisseur validés par erreur (`documentation/folie-shop/plan-stock.md`,
 * § 4.5, § 4.7, § 9.2, lot S7).
 *
 * Ce que ces e2e éprouvent et qu'aucun test unitaire ne peut prouver : ce qui
 * est relu en base redonne zéro au millicentime avec l'original, mouvements et
 * écarts réunis ; deux contre-passations lancées ensemble n'en écrivent qu'une ;
 * une contre-passation et une validation croisées ne comptent pas les mêmes
 * pièces deux fois ; la base garde l'original et refuse un second passage.
 *
 * Chaque scène finit par comparer la somme du registre à la valeur tenue.
 */
import { instantToLocal } from "@lfd/contracts";
import { CommandBus } from "@nestjs/cqrs";

import { PostStockMovementsCommand } from "../src/folie-shop/stock/ledger/application/post-stock-movements.js";
import { MediaStore } from "../src/platform/storage/media-store.js";
import { staffWithRole } from "./delivery-driver-scene.js";
import { ADMIN_VERIFIER_OVERRIDE } from "./delivery-rounds-scene.js";
import { bootstrapE2e, jsonBody, type E2eContext } from "./e2e-harness.js";
import { purchasingScene, PURCHASING, type OrderedItem } from "./folie-shop-purchasing-scene.js";
import { messageOf, statuses, stockScene, type Place } from "./folie-shop-stock-scene.js";
import { InMemoryMediaStore } from "./in-memory-media-store.js";
import { freshIntent } from "./intent-key.js";

const INVOICES = `${PURCHASING}/supplier-invoices`;
const COSTS = `${PURCHASING}/shipment-costs`;
const TODAY = instantToLocal(new Date()).day;
const COST_SOURCES = ["folie_shop_landed_cost", "folie_shop_landed_cost_reversal"];
const INVOICE_SOURCES = ["folie_shop_supplier_invoice", "folie_shop_supplier_invoice_reversal"];

let ctx: E2eContext;

beforeAll(async () => {
  ctx = await bootstrapE2e({
    overrides: [ADMIN_VERIFIER_OVERRIDE, { token: MediaStore, value: new InMemoryMediaStore() }],
  });
});

afterAll(async () => {
  await ctx.close();
});

beforeEach(async () => {
  await ctx.reset();
});

const { admin, created, warehouse, expectBooksBalanced } = stockScene(() => ctx);
const { supplier, skus, placedOrder, received } = purchasingScene(() => ctx);

const late = (shipmentId: string, amountCents: number, allocation = "value") =>
  created(`${COSTS}/${shipmentId}/late`, {
    ...{ kind: "forwarding", amountCents, invoiceReference: "TR-88", allocation },
  });
const reverseCost = (shipmentId: string, id: string, reason = "saisi deux fois, 6143 €") =>
  admin().post(`${COSTS}/${shipmentId}/${id}/reverse`).send({ reason });

const validate = (id: string) => admin().post(`${INVOICES}/${id}/validate`);
const reverse = (id: string, reason = "mauvais prix, 7919 $") =>
  admin().post(`${INVOICES}/${id}/reverse`).send({ reason });

/** Une facture d'une ligne dont chaque écart est accepté, prête à valider. */
async function ready(supplierId: string, number: string, item: OrderedItem, pieces: number) {
  const id = await created(INVOICES, {
    ...{ supplierId, number, issuedOn: TODAY, currencyCode: "USD" },
  });
  const line = `${INVOICES}/${id}/lines/${item.itemId}`;
  await admin().put(line).send({ pieces, unitPriceMinor: 490 }).expect(204);
  const read = jsonBody<{
    lines: readonly { gaps: readonly { kind: string; pieces: number }[] }[];
  }>(await admin().get(`${INVOICES}/${id}`).expect(200));
  for (const gap of read.lines[0]?.gaps ?? []) {
    await admin()
      .put(`${line}/accepted-gap`)
      .send({ kind: gap.kind, pieces: gap.pieces, reason: "Accord" })
      .expect(204);
  }
  return id;
}

async function validated(supplierId: string, number: string, item: OrderedItem, pieces: number) {
  const id = await ready(supplierId, number, item, pieces);
  await validate(id).expect(204);
  return id;
}

const sell = (place: Place, sku: string, quantity: number) =>
  ctx.app.get(CommandBus).execute<PostStockMovementsCommand, void>(
    new PostStockMovementsCommand({ type: "e2e", id: freshIntent() }, [
      {
        kind: "exit",
        reason: "shop_sales",
        itemRef: sku,
        quantity,
        place: { locationId: place.id, binId: place.bin },
      },
    ]),
  );

/** Ce que ces gestes ont écrit, par article, mouvements et écarts réunis. */
async function writtenBySku(sources: readonly string[]): Promise<Readonly<Record<string, bigint>>> {
  const where = { sourceType: { in: [...sources] } };
  const movements = await ctx.prisma.folieShopStockMovement.findMany({ where });
  const variances = await ctx.prisma.folieShopStockCostVariance.findMany({ where });
  const totals: Record<string, bigint> = {};
  for (const { itemRef, amount } of [
    ...movements.map((row) => ({ itemRef: row.itemRef, amount: row.valueMillicents })),
    ...variances.map((row) => ({ itemRef: row.itemRef ?? "", amount: row.amountMillicents })),
  ]) {
    totals[itemRef] = (totals[itemRef] ?? 0n) + amount;
  }
  return totals;
}

const movementsOf = (sourceType: string) =>
  ctx.prisma.folieShopStockMovement.findMany({
    where: { sourceType },
    orderBy: { itemRef: "asc" },
  });

/** Dix mugs à 4,50 $, commandés et tous reçus au dollar à 1,0832. */
async function tenReceived() {
  const [supplierId, place] = [await supplier(), await warehouse()];
  const [sku = ""] = await skus(1);
  const item = await placedOrder(supplierId, place.id, { sku, pieces: 10, unitPriceMinor: 450 });
  const shipmentId = await received(place.id, [[item, 10]], { USD: "1.0832" });
  return { supplierId, place, sku, item, shipmentId };
}

describe("Folie Shop — la fraction en stock d'un écart de facture", () => {
  /** Régression : chaque réception mesurait sa fraction seule, et le stock prenait tout l'écart. */
  it("dix pièces restantes sur deux réceptions de dix : le stock prend la moitié, au premier entrepôt", async () => {
    const [supplierId, place] = [await supplier(), await warehouse()];
    const elsewhere = await warehouse();
    const [sku = ""] = await skus(1);
    const item = await placedOrder(supplierId, place.id, { sku, pieces: 20, unitPriceMinor: 450 });
    await received(place.id, [[item, 10]], { USD: "1.0832" });
    await received(elsewhere.id, [[item, 10]], { USD: "1.10" });
    await sell(place, sku, 10);
    await expectBooksBalanced();

    const id = await validated(supplierId, "NB-001", item, 20);
    // 4,00 $ à 1,0832 et à 1,10 : 369 276 + 363 636, la moitié à chacun.
    expect(await movementsOf("folie_shop_supplier_invoice")).toMatchObject([
      { valueMillicents: 366_456n, locationId: place.id, binId: place.bin, delta: 0 },
    ]);
    expect(await ctx.prisma.folieShopStockCostVariance.findMany()).toMatchObject([
      { itemRef: sku, amountMillicents: 366_456n },
    ]);

    await reverse(id).expect(204);
    expect(await writtenBySku(INVOICE_SOURCES)).toEqual({ [sku]: 0n });
    await expectBooksBalanced();
  });
});

describe("Folie Shop — contre-passer un frais tardif", () => {
  it("reprend l'opposé par article, au stock d'aujourd'hui, et garde l'original écrit", async () => {
    const [supplierId, place] = [await supplier(), await warehouse()];
    const [skuA = "", skuB = ""] = await skus(2);
    const line = { pieces: 10, unitPriceMinor: 450 };
    const first = await placedOrder(supplierId, place.id, { ...line, sku: skuA });
    const second = await placedOrder(supplierId, place.id, { ...line, sku: skuB });
    const contents = [
      [first, 10],
      [second, 5],
    ] as const;
    const shipmentId = await received(place.id, contents, { USD: "1.0832" });
    await sell(place, skuA, 7);
    const kept = await late(shipmentId, 777);
    const id = await late(shipmentId, 10_001, "pieces");
    await sell(place, skuB, 5);
    const before = await expectBooksBalanced();

    expect(messageOf(await reverseCost(shipmentId, id, " ").expect(400))).toContain("motif");
    await reverseCost(shipmentId, id).expect(204);
    // 66,67333 € de SKU-A, dont trois pièces sur dix restent ; plus aucune de SKU-B.
    expect(await movementsOf("folie_shop_landed_cost_reversal")).toMatchObject([
      { itemRef: skuA, valueMillicents: -2_000_200n, sourceId: id },
    ]);
    const totals = await writtenBySku(COST_SOURCES);
    expect((totals[skuA] ?? 0n) + (totals[skuB] ?? 0n)).toBe(777_000n);
    expect(await expectBooksBalanced()).toBe(before - 2_000_200n);

    const costs = jsonBody<object>(await admin().get(`${COSTS}/${shipmentId}`).expect(200));
    expect(costs).toMatchObject({
      totalCents: 777,
      costs: [{ id: kept }],
      reversed: [{ id, amountCents: 10_001, reversal: { reason: "saisi deux fois, 6143 €" } }],
    });
    await reverseCost(shipmentId, id).expect(409);
    for (const data of [{ reversedAt: new Date() }, { amountCents: 1 }, { reversedAt: null }]) {
      await expect(
        ctx.prisma.folieShopLandedCost.update({ where: { id }, data }),
      ).rejects.toThrow();
    }
  });

  it("deux contre-passations lancées ensemble : une seule s'écrit", async () => {
    const { shipmentId, sku } = await tenReceived();
    const before = await expectBooksBalanced();
    const id = await late(shipmentId, 333);
    const both = [reverseCost(shipmentId, id), reverseCost(shipmentId, id)];
    expect(statuses(await Promise.all(both))).toEqual([204, 409]);
    expect(await writtenBySku(COST_SOURCES)).toEqual({ [sku]: 0n });
    expect(await expectBooksBalanced()).toBe(before);
  });
});

describe("Folie Shop — contre-passer une facture", () => {
  it("elle ne compte plus, son numéro se reprend, et la valeur revient où elle était", async () => {
    const { supplierId, item, sku } = await tenReceived();
    const before = await expectBooksBalanced();
    const id = await validated(supplierId, "NB-001", item, 10);
    expect(await expectBooksBalanced()).toBe(before + 369_276n);
    await reverse(id).expect(204);
    expect(await expectBooksBalanced()).toBe(before);
    expect(await writtenBySku(INVOICE_SOURCES)).toEqual({ [sku]: 0n });
    const due = await admin().get(`${INVOICES}/liabilities`).expect(200);
    expect(jsonBody<readonly object[]>(due)).toEqual([]);

    const read = jsonBody<object>(await admin().get(`${INVOICES}/${id}`).expect(200));
    expect(read).toMatchObject({
      status: "reversed",
      reversalReason: "mauvais prix, 7919 $",
      lines: [{ pieces: 10, received: 10, invoicedBefore: 0 }],
    });
    const again = await validated(supplierId, "nb-001", item, 10);
    expect(
      jsonBody<readonly { id: string }[]>(
        await admin().get(`${INVOICES}?status=validated`).expect(200),
      ).map((row) => row.id),
    ).toEqual([again]);
    await reverse(id).expect(409);
    await expect(
      ctx.prisma.folieShopSupplierInvoice.update({ where: { id }, data: { status: "validated" } }),
    ).rejects.toThrow();
    await expect(
      ctx.prisma.folieShopSupplierInvoice.update({
        where: { id: again },
        data: { status: "reversed", reversedAt: new Date(), reversalReason: "x", number: "Z" },
      }),
    ).rejects.toThrow(/ne change plus/);
    await expectBooksBalanced();
  });

  it("de la plus récente à la plus ancienne : le refus nomme la suivante", async () => {
    const { supplierId, item, sku } = await tenReceived();
    const first = await validated(supplierId, "NB-001", item, 4);
    const second = await validated(supplierId, "NB-002", item, 6);
    const refused = await reverse(first).expect(409);
    expect(messageOf(refused)).toMatch(/NB-001.*Contre-passez d'abord.*NB-002/);
    await reverse(second).expect(204);
    await reverse(first).expect(204);
    expect(await writtenBySku(INVOICE_SOURCES)).toEqual({ [sku]: 0n });
    await expectBooksBalanced();
  });

  it("lancée deux fois ensemble : une seule s'écrit", async () => {
    const { supplierId, item, sku } = await tenReceived();
    const before = await expectBooksBalanced();
    const id = await validated(supplierId, "NB-001", item, 10);
    expect(statuses(await Promise.all([reverse(id), reverse(id)]))).toEqual([204, 409]);
    expect(await movementsOf("folie_shop_supplier_invoice_reversal")).toHaveLength(1);
    expect(await writtenBySku(INVOICE_SOURCES)).toEqual({ [sku]: 0n });
    expect(await expectBooksBalanced()).toBe(before);
  });

  it("croisée avec la validation d'une suivante : l'une des deux est refusée", async () => {
    const { supplierId, item } = await tenReceived();
    const first = await validated(supplierId, "NB-001", item, 5);
    const second = await ready(supplierId, "NB-002", item, 5);
    // Validée d'abord, la seconde retient la première ; contre-passée d'abord, la
    // première laisse cinq pièces non facturées que personne n'a acceptées.
    const crossed = await Promise.all([reverse(first), validate(second)]);
    expect(statuses(crossed)).toEqual([204, 409]);
    await expectBooksBalanced();
  });
});

describe("Folie Shop — ce qu'une facture oublie", () => {
  it("signale l'article reçu de la même commande et absent de ses lignes, sans bloquer", async () => {
    const { supplierId, place, item } = await tenReceived();
    const orderId = await created(`${PURCHASING}/orders`, {
      ...{ supplierId, destinationLocationId: place.id, supplierReference: null },
      estimatedArrivalOn: TODAY,
    });
    const path = `${PURCHASING}/orders/${orderId}`;
    const other = item.sku;
    for (const pieces of [4, 6]) {
      const lineId = await created(`${path}/lines/pieces`, { sku: other, pieces });
      await admin()
        .put(`${PURCHASING}/order-prices/${orderId}/lines/${lineId}`)
        .send({ unitPriceMinor: 450 })
        .expect(204);
    }
    await admin().post(`${path}/place`).expect(204);
    const order = jsonBody<{ lines: readonly { items: readonly { id: string }[] }[] }>(
      await admin().get(path).expect(200),
    );
    const [one, two] = order.lines.map((line) => ({
      ...{ sku: other, orderId, itemId: line.items[0]?.id ?? "" },
    }));
    if (one === undefined || two === undefined) {
      throw new Error("La commande n'a pas ses deux lignes.");
    }
    await received(place.id, [[one, 4]], { USD: "1.0832" });
    await received(place.id, [[two, 6]], { USD: "1.0832" });
    const id = await created(INVOICES, {
      ...{ supplierId, number: "NB-009", issuedOn: TODAY, currencyCode: "USD" },
    });
    await admin()
      .put(`${INVOICES}/${id}/lines/${one.itemId}`)
      .send({ pieces: 4, unitPriceMinor: 450 })
      .expect(204);
    const read = async () =>
      jsonBody<{ receivedNotInvoiced: readonly object[] }>(
        await admin().get(`${INVOICES}/${id}`).expect(200),
      ).receivedNotInvoiced;
    const missing = {
      orderItemId: two.itemId,
      sku: other,
      received: 6,
      invoiced: 0,
      uninvoiced: 6,
    };
    expect(await read()).toMatchObject([missing]);
    await validate(id).expect(204);
    expect(await read()).toMatchObject([missing]);
  });
});

describe("Folie Shop — les droits d'une contre-passation", () => {
  it("demande le droit de la valeur, et le journal tait le motif", async () => {
    const { supplierId, item, shipmentId } = await tenReceived();
    const id = await validated(supplierId, "NB-001", item, 10);
    const costId = await late(shipmentId, 500);
    const grants = [{ resource: "folie_shop_purchasing", action: "write" }];
    await admin()
      .post("/admin/staff-roles")
      .send({ key: "achats", label: "achats", grants })
      .expect(201);
    const { agent } = await staffWithRole(ctx, "acheteuse", "achats");
    const reason = { reason: "non" };
    await agent.post(`${INVOICES}/${id}/reverse`).send(reason).expect(403);
    await agent.post(`${COSTS}/${shipmentId}/${costId}/reverse`).send(reason).expect(403);
    await reverse(id).expect(204);
    await reverseCost(shipmentId, costId).expect(204);
    const facts = await ctx.prisma.activityEvent.findMany({
      where: { type: { endsWith: "reversed" } },
      orderBy: { type: "asc" },
    });
    expect(facts.map((fact) => fact.type)).toEqual([
      "folie_shop_shipment.late_cost_reversed",
      "folie_shop_supplier_invoice.reversed",
    ]);
    expect(JSON.stringify(facts.map((fact) => fact.payload))).not.toMatch(/6143|7919/);
  });
});
