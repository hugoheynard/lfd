/**
 * E2E des **réceptions de la Folie Shop** — ouverture, comptage au scan,
 * pièces non annoncées, change, frais d'approche, validation
 * (`documentation/folie-shop/plan-stock.md`, § 4.5, § 4.6, § 5.6, § 6, § 9, lot S5).
 *
 * Ce que ces e2e éprouvent et qu'aucun test unitaire ne peut prouver : une
 * lecture renvoyée en parallèle ne compte qu'une fois ; deux validations
 * lancées ensemble n'entrent les pièces qu'une fois ; un frais ajouté
 * pendant la validation est dans la valeur ou refusé ; le stock, sa valeur
 * et les achats changent dans une seule transaction ; la base fige une
 * réception validée ; le dépôt ne voit aucun montant.
 *
 * Chaque scène finit par comparer la somme du registre à la valeur tenue.
 */
import { addDays, instantToLocal } from "@lfd/contracts";

import { VariantByBarcodeReader } from "../src/folie-shop/catalogue/channels/index.js";
import { MediaStore } from "../src/platform/storage/media-store.js";
import { staffWithRole } from "./delivery-driver-scene.js";
import { ADMIN_VERIFIER_OVERRIDE } from "./delivery-rounds-scene.js";
import { bootstrapE2e, jsonBody, type E2eContext } from "./e2e-harness.js";
import { shelfScene } from "./folie-shop-shelf-scene.js";
import { InMemoryMediaStore } from "./in-memory-media-store.js";
import { INTENT_KEY, freshIntent } from "./intent-key.js";

const PURCHASING = "/folie-shop/admin/purchasing";
const ORDERS = `${PURCHASING}/orders`;
const SHIPMENTS = `${PURCHASING}/shipments`;
const COSTS = `${PURCHASING}/shipment-costs`;
const LOCATIONS = "/folie-shop/admin/stock/locations";
const RECEIPTS = "/folie-shop/admin/stock/receipts";
const VALUES = "/folie-shop/admin/stock-value/receipts";
const TODAY = instantToLocal(new Date()).day;

interface Created {
  readonly id: string;
}
interface ReceiptView {
  readonly status: string;
  readonly binId: string;
  readonly lines: readonly {
    readonly orderItemId: string;
    readonly sku: string;
    readonly expected: number;
    readonly good: number;
    readonly damaged: number;
    readonly gap: number;
    readonly attached: boolean;
  }[];
  readonly unexpected: readonly object[];
  readonly setAside: readonly { readonly scanId: string; readonly code: string }[];
  readonly missingRates: readonly string[];
}
interface ValueView {
  readonly currencies: readonly object[];
  readonly entered: {
    readonly lines: readonly {
      readonly sku: string;
      readonly goodsMillicents: string;
      readonly landedMillicents: string;
    }[];
    readonly offOrder: readonly object[];
    readonly unallocatedMillicents: string;
    readonly totalMillicents: string;
  } | null;
}
interface Item {
  readonly sku: string;
  readonly orderId: string;
  readonly itemId: string;
}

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

const { admin, category, onlineMug } = shelfScene(() => ctx);

async function created(path: string, body: object): Promise<string> {
  const response = await admin().post(path).set(INTENT_KEY, freshIntent()).send(body).expect(201);
  return jsonBody<Created>(response).id;
}

const supplier = (name = "Atelier Ningbo", currencyCode = "USD") =>
  created(`${PURCHASING}/suppliers`, {
    name,
    countryCode: "CN",
    contact: null,
    currencyCode,
    manufacturingLeadDays: 30,
    transitLeadDays: 40,
  });

const warehouse = () => created(LOCATIONS, { kind: "warehouse", name: "Entrepôt de Lyon" });
const quarantine = (hostId: string, name = "Quarantaine") =>
  created(`${LOCATIONS}/quarantine`, { name, hostId });

async function mug(categoryId: string, slug: string): Promise<string> {
  return (await onlineMug(categoryId, slug, 1000)).variants[0]?.sku ?? "";
}

async function placedOrder(
  supplierId: string,
  warehouseId: string,
  line: { sku: string; pieces: number; unitPriceMinor: number },
): Promise<Item> {
  const orderId = await created(ORDERS, {
    supplierId,
    destinationLocationId: warehouseId,
    estimatedArrivalOn: addDays(TODAY, 30),
    supplierReference: null,
  });
  const lineId = await created(`${ORDERS}/${orderId}/lines/pieces`, {
    sku: line.sku,
    pieces: line.pieces,
  });
  await admin()
    .put(`${PURCHASING}/order-prices/${orderId}/lines/${lineId}`)
    .send({ unitPriceMinor: line.unitPriceMinor })
    .expect(204);
  await admin().post(`${ORDERS}/${orderId}/place`).expect(204);
  const order = jsonBody<{ lines: readonly { items: readonly Created[] }[] }>(
    await admin().get(`${ORDERS}/${orderId}`).expect(200),
  );
  return { sku: line.sku, orderId, itemId: order.lines[0]?.items[0]?.id ?? "" };
}

/** Un conteneur arrivé, chargé de ces pièces ; son identifiant. */
async function arrivedShipment(
  warehouseId: string,
  contents: readonly (readonly [Item, number])[],
  beforeDeparture: (id: string) => Promise<void> = () => Promise.resolve(),
): Promise<string> {
  const id = await created(SHIPMENTS, {
    reference: "MSKU-1",
    carrier: null,
    destinationLocationId: warehouseId,
    expectedArrivalOn: null,
  });
  for (const [item, pieces] of contents) {
    await admin().put(`${SHIPMENTS}/${id}/lines/${item.itemId}`).send({ pieces }).expect(204);
  }
  await beforeDeparture(id);
  await admin().post(`${SHIPMENTS}/${id}/depart`).send({ departedOn: TODAY }).expect(204);
  await admin().post(`${SHIPMENTS}/${id}/arrive`).send({ arrivedOn: TODAY }).expect(204);
  return id;
}

const openReceipt = (shipmentId: string) => created(RECEIPTS, { shipmentId });

const count = (id: string, sku: string, good: number, damaged = 0) =>
  admin().put(`${RECEIPTS}/${id}/counts/${sku}`).send({ good, damaged }).expect(204);

const setRate = (id: string, currency: string, perEuro: string) =>
  admin()
    .put(`${VALUES}/${id}/rates/${currency}`)
    .send({ perEuro, ratedOn: TODAY, source: "BNP, solde" })
    .expect(204);

const scan = (id: string, scans: readonly object[]) =>
  admin().post(`${RECEIPTS}/${id}/scans`).send({ scans });

const validate = (id: string) => admin().post(`${RECEIPTS}/${id}/validate`);

async function readReceipt(id: string): Promise<ReceiptView> {
  return jsonBody<ReceiptView>(await admin().get(`${RECEIPTS}/${id}`).expect(200));
}

async function readValue(id: string): Promise<ValueView> {
  return jsonBody<ValueView>(await admin().get(`${VALUES}/${id}`).expect(200));
}

/** La somme du registre égale la valeur tenue, SKU par SKU ; rend la valeur totale. */
async function expectLedgerMatchesValue(): Promise<bigint> {
  const movements = await ctx.prisma.folieShopStockMovement.findMany();
  const values = await ctx.prisma.folieShopStockValue.findMany();
  for (const value of values) {
    const own = movements.filter((movement) => movement.itemRef === value.itemRef);
    expect(value.valueMillicents).toBe(own.reduce((sum, row) => sum + row.valueMillicents, 0n));
    expect(value.quantity).toBe(own.reduce((sum, row) => sum + row.delta, 0));
  }
  const inValue = await admin().get("/folie-shop/admin/stock-value/checks").expect(200);
  expect(jsonBody<readonly unknown[]>(inValue)).toEqual([]);
  const inPieces = await admin().get("/folie-shop/admin/stock/checks/balances").expect(200);
  expect(jsonBody<object>(inPieces)).toEqual({
    levels: [],
    allocations: [],
    allocationsAgainstLevels: [],
  });
  return values.reduce((sum, value) => sum + value.valueMillicents, 0n);
}

/** Dix mugs commandés à 4,50 $ et arrivés ; leur réception ouverte, le dollar à 1,0832. */
async function simpleReceipt(pieces = 10) {
  const [supplierId, warehouseId] = [await supplier(), await warehouse()];
  const sku = await mug(await category("mugs"), "mug-a");
  const item = await placedOrder(supplierId, warehouseId, { sku, pieces, unitPriceMinor: 450 });
  const shipmentId = await arrivedShipment(warehouseId, [[item, pieces]]);
  const receiptId = await openReceipt(shipmentId);
  await setRate(receiptId, "USD", "1.0832");
  return { supplierId, warehouseId, sku, item, shipmentId, receiptId };
}

describe("Folie Shop — recevoir un conteneur", () => {
  it("deux devises, des frais, de l'abîmé : tout entre au millicentime, et les achats le savent", async () => {
    const warehouseId = await warehouse();
    const quarantineId = await quarantine(warehouseId);
    const categoryId = await category("mugs");
    const [skuA, skuB] = [await mug(categoryId, "mug-a"), await mug(categoryId, "mug-b")];
    const ningbo = await supplier();
    const osaka = await supplier("Osaka Print", "JPY");
    const first = await placedOrder(ningbo, warehouseId, {
      sku: skuA,
      pieces: 7,
      unitPriceMinor: 333,
    });
    const second = await placedOrder(ningbo, warehouseId, {
      sku: skuA,
      pieces: 20,
      unitPriceMinor: 455,
    });
    const third = await placedOrder(osaka, warehouseId, {
      sku: skuB,
      pieces: 13,
      unitPriceMinor: 1999,
    });
    const shipmentId = await arrivedShipment(warehouseId, [
      [first, 7],
      [second, 10],
      [third, 13],
    ]);
    const cost = (kind: string, amountCents: number, allocation: string) =>
      created(`${COSTS}/${shipmentId}`, { kind, amountCents, invoiceReference: null, allocation });
    await cost("freight", 125_001, "value");
    await cost("forwarding", 7_777, "pieces");

    const awaited = await admin().get(`${RECEIPTS}/awaited`).expect(200);
    expect(jsonBody<readonly object[]>(awaited)).toMatchObject([{ id: shipmentId, pieces: 30 }]);
    const receiptId = await openReceipt(shipmentId);
    const left = await admin().get(`${RECEIPTS}/awaited`).expect(200);
    expect(jsonBody<readonly object[]>(left)).toEqual([]);

    await count(receiptId, skuA, 14, 2);
    await count(receiptId, skuB, 13);
    expect((await readReceipt(receiptId)).missingRates).toEqual(["JPY", "USD"]);
    const unrated = await validate(receiptId).expect(409);
    expect(jsonBody<{ message: string }>(unrated).message).toMatch(/JPY.*USD/);
    await setRate(receiptId, "USD", "1.0832");
    await setRate(receiptId, "JPY", "163.52");
    await validate(receiptId).expect(204);

    // 7 × 3,33 $ et 9 × 4,55 $ à 1,0832 ; 13 × 1 999 ¥ à 163,52.
    const goods = [2_151_957n, 3_780_465n, 15_892_246n];
    const entered = (await readValue(receiptId)).entered;
    expect(entered?.lines.map((line) => BigInt(line.goodsMillicents))).toEqual(goods);
    const landed = (entered?.lines ?? []).reduce(
      (sum, line) => sum + BigInt(line.landedMillicents),
      0n,
    );
    expect(landed).toBe((125_001n + 7_777n) * 1000n);
    const total = goods.reduce((sum, value) => sum + value, landed);
    expect(entered?.totalMillicents).toBe(String(total));
    expect(entered?.unallocatedMillicents).toBe("0");
    expect(await expectLedgerMatchesValue()).toBe(total);

    const damaged = await ctx.prisma.folieShopStockLevel.findMany({
      where: { locationId: quarantineId },
    });
    expect(damaged).toMatchObject([{ itemRef: skuA, onHand: 2 }]);
    const statusOf = async (orderId: string) =>
      jsonBody<{ status: string }>(await admin().get(`${ORDERS}/${orderId}`).expect(200)).status;
    expect(await statusOf(first.orderId)).toBe("closed");
    expect(await statusOf(second.orderId)).toBe("placed");
    expect(await statusOf(third.orderId)).toBe("closed");
    const order = await admin().get(`${ORDERS}/${second.orderId}`).expect(200);
    expect(jsonBody<object>(order)).toMatchObject({ lines: [{ items: [{ received: 9 }] }] });
    const received = await admin().get(`${SHIPMENTS}/${shipmentId}`).expect(200);
    expect(jsonBody<object>(received)).toMatchObject({ status: "received" });
    await admin()
      .post(`${COSTS}/${shipmentId}`)
      .set(INTENT_KEY, freshIntent())
      .send({ kind: "other", amountCents: 1, invoiceReference: null })
      .expect(409);
  });

  it("une réception validée est figée, en base aussi", async () => {
    const { sku, receiptId } = await simpleReceipt();
    await count(receiptId, sku, 10);
    await validate(receiptId).expect(204);
    await admin()
      .put(`${RECEIPTS}/${receiptId}/counts/${sku}`)
      .send({ good: 9, damaged: 0 })
      .expect(409);
    const tables = [
      ctx.prisma.folieShopStockReceipt.updateMany({ data: { status: "counting" } }),
      ctx.prisma.folieShopStockReceiptCount.updateMany({ data: { good: 1 } }),
      ctx.prisma.folieShopStockReceiptLine.updateMany({ data: { good: 1 } }),
      ctx.prisma.folieShopStockReceiptRate.deleteMany(),
      ctx.prisma.folieShopStockReceiptLineValue.updateMany({ data: { goodsMillicents: 1n } }),
      ctx.prisma.folieShopShipmentReceiptLine.updateMany({ data: { pieces: 1 } }),
    ];
    for (const result of await Promise.allSettled(tables)) {
      expect(result.status).toBe("rejected");
    }
  });

  it("la réception s'ouvre une fois, sur un conteneur arrivé", async () => {
    const { warehouseId, shipmentId } = await simpleReceipt();
    await admin().post(RECEIPTS).set(INTENT_KEY, freshIntent()).send({ shipmentId }).expect(409);
    const planned = await created(SHIPMENTS, {
      reference: "MSKU-2",
      carrier: null,
      destinationLocationId: warehouseId,
      expectedArrivalOn: null,
    });
    const refused = await admin()
      .post(RECEIPTS)
      .set(INTENT_KEY, freshIntent())
      .send({ shipmentId: planned })
      .expect(409);
    expect(jsonBody<{ message: string }>(refused).message).toContain("prévu");
  });
});

describe("Folie Shop — les gestes lancés ensemble", () => {
  it("deux validations : une seule entre les pièces", async () => {
    const { sku, receiptId } = await simpleReceipt();
    await count(receiptId, sku, 10);
    const responses = await Promise.all([validate(receiptId), validate(receiptId)]);
    expect(responses.map((response) => response.status).sort()).toEqual([204, 409]);
    expect(await ctx.prisma.folieShopStockMovement.count()).toBe(1);
    // 10 × 4,50 $ ÷ 1,0832.
    expect(await expectLedgerMatchesValue()).toBe(4_154_357n);
  });

  it("deux ouvertures : une seule réception", async () => {
    const [supplierId, warehouseId] = [await supplier(), await warehouse()];
    const sku = await mug(await category("mugs"), "mug-a");
    const item = await placedOrder(supplierId, warehouseId, { sku, pieces: 1, unitPriceMinor: 1 });
    const shipmentId = await arrivedShipment(warehouseId, [[item, 1]]);
    const open = () => admin().post(RECEIPTS).set(INTENT_KEY, freshIntent()).send({ shipmentId });
    const responses = await Promise.all([open(), open()]);
    expect(responses.map((response) => response.status).sort()).toEqual([201, 409]);
  });

  it("le même lot de lectures envoyé trois fois ne compte qu'une fois", async () => {
    const { sku, receiptId } = await simpleReceipt();
    const batch = (from: number, to: number) =>
      Array.from({ length: to - from }, (_, n) => ({ scanId: `s-${String(from + n)}`, code: sku }));
    const responses = await Promise.all([
      scan(receiptId, batch(0, 6)),
      scan(receiptId, batch(0, 6)),
      scan(receiptId, batch(3, 9)),
    ]);
    expect(responses.map((response) => response.status)).toEqual([204, 204, 204]);
    expect((await readReceipt(receiptId)).lines).toMatchObject([{ good: 9, gap: -1 }]);
    await expect(
      ctx.prisma.folieShopStockReceiptScan.create({
        data: {
          receiptId,
          scanId: "s-0",
          code: sku,
          condition: "good",
          outcome: "counted",
          targetKind: "item",
          targetId: sku,
          scannedAt: new Date(),
        },
      }),
    ).rejects.toThrow();
    await expect(
      ctx.prisma.folieShopStockReceiptScan.deleteMany({ where: { receiptId } }),
    ).rejects.toThrow(/ne change pas/);
  });

  it("un frais ajouté pendant la validation est dans la valeur, ou refusé", async () => {
    const { sku, receiptId, shipmentId } = await simpleReceipt();
    await count(receiptId, sku, 10);
    const [validated, added] = await Promise.all([
      validate(receiptId),
      admin()
        .post(`${COSTS}/${shipmentId}`)
        .set(INTENT_KEY, freshIntent())
        .send({ kind: "freight", amountCents: 1_000, invoiceReference: null }),
    ]);
    expect(validated.status).toBe(204);
    expect([201, 409]).toContain(added.status);
    const landed = added.status === 201 ? 1_000_000n : 0n;
    expect(await expectLedgerMatchesValue()).toBe(4_154_357n + landed);
  });
});

describe("Folie Shop — ce qu'on scanne", () => {
  it("l'UPC-A et l'EAN-13 de la même déclinaison rendent le même SKU", async () => {
    const sku = await mug(await category("mugs"), "mug-a");
    await ctx.prisma.folieShopVariant.update({
      where: { sku },
      data: { gtin: "036000291452", gtinKey: "00036000291452" },
    });
    const codes = ["036000291452", "0036000291452", "036000291453", sku, "INCONNU"];
    const found = await ctx.app.get(VariantByBarcodeReader).skusByCode(codes);
    expect([...found]).toEqual([
      ["036000291452", sku],
      ["0036000291452", sku],
      [sku, sku],
    ]);
  });

  it("un carton de la liste va à sa commande, un carton fournisseur compte autant qu'on le lit", async () => {
    const [supplierId, warehouseId] = [await supplier(), await warehouse()];
    const sku = await mug(await category("mugs"), "mug-a");
    const line = { sku, pieces: 30, unitPriceMinor: 450 };
    const older = await placedOrder(supplierId, warehouseId, line);
    const newer = await placedOrder(supplierId, warehouseId, line);
    await created(`${PURCHASING}/supplier-packs`, {
      supplierId,
      reference: "UNI-6",
      barcode: "PACK-6",
      lines: [{ sku, pieces: 6 }],
    });
    const shipmentId = await arrivedShipment(warehouseId, [], async (id) => {
      await admin()
        .post(`${SHIPMENTS}/${id}/packing-lists`)
        .set(INTENT_KEY, freshIntent())
        .attach("file", Buffer.from(`CTN,SKU,QTY\nC1,${sku},30\nC2,${sku},12\n`), "liste.csv")
        .field(
          "request",
          JSON.stringify({ supplierId, columns: { carton: "CTN", pieces: "QTY", code: "SKU" } }),
        )
        .expect(201);
    });
    const receiptId = await openReceipt(shipmentId);
    await scan(receiptId, [
      { scanId: "a", code: "C2" },
      { scanId: "b", code: "PACK-6" },
      { scanId: "c", code: "PACK-6", condition: "damaged" },
      { scanId: "d", code: "C2" },
      { scanId: "e", code: "C9" },
    ]).expect(204);
    const view = await readReceipt(receiptId);
    expect(view.lines).toMatchObject([
      { orderItemId: older.itemId, expected: 30, good: 12, damaged: 0 },
      { orderItemId: newer.itemId, expected: 12, good: 6, damaged: 6 },
    ]);
    expect(view.setAside).toMatchObject([{ scanId: "e", code: "C9" }]);

    await setRate(receiptId, "USD", "1.0832");
    const held = await validate(receiptId).expect(409);
    expect(jsonBody<{ message: string }>(held).message).toContain("C9");
    await admin().post(`${RECEIPTS}/${receiptId}/scans/e/dismiss`).expect(204);
    await admin().post(`${RECEIPTS}/${receiptId}/scans/e/dismiss`).expect(404);

    const unplaced = await validate(receiptId).expect(409);
    expect(jsonBody<{ code: string }>(unplaced).code).toBe(
      "folie_shop.stock_receipt.quarantine_not_single",
    );
    await quarantine(warehouseId);
    const second = await quarantine(warehouseId, "Retours abîmés");
    await validate(receiptId).expect(409);
    await admin().post(`${LOCATIONS}/${second}/archive`).expect(204);
    await validate(receiptId).expect(204);
    await expectLedgerMatchesValue();
  });
});

describe("Folie Shop — une pièce que le conteneur n'annonçait pas", () => {
  it("rattachée elle prend le prix de sa commande, hors commande elle entre à zéro", async () => {
    const { supplierId, warehouseId, sku, receiptId } = await simpleReceipt();
    const categoryId = await category("tasses");
    const [owed, gift] = [await mug(categoryId, "mug-b"), await mug(categoryId, "mug-c")];
    const other = await placedOrder(supplierId, warehouseId, {
      sku: owed,
      pieces: 5,
      unitPriceMinor: 200,
    });
    await count(receiptId, sku, 10);
    await count(receiptId, owed, 2);
    await count(receiptId, gift, 1);
    await validate(receiptId).expect(409);
    const unexpected = `${RECEIPTS}/${receiptId}/unexpected`;
    const proposed = await admin().get(`${unexpected}/${owed}/order-items`).expect(200);
    expect(jsonBody<readonly object[]>(proposed)).toMatchObject([
      { orderItemId: other.itemId, remaining: 5 },
    ]);
    await admin()
      .put(`${unexpected}/${gift}/order-item`)
      .send({ orderItemId: other.itemId })
      .expect(409);
    await admin().post(`${unexpected}/${owed}/off-order`).expect(204);
    await admin()
      .put(`${unexpected}/${owed}/order-item`)
      .send({ orderItemId: other.itemId })
      .expect(204);
    await admin().post(`${unexpected}/${gift}/off-order`).expect(204);
    await validate(receiptId).expect(204);

    const { entered } = await readValue(receiptId);
    // 2 × 2,00 $ ÷ 1,0832 = 3,69276…€.
    expect(entered?.lines.map((line) => line.goodsMillicents)).toEqual(["4154357", "369276"]);
    expect(entered?.offOrder).toEqual([
      {
        ...{ sku: gift, pieces: 1, valueMillicents: "0" },
        article: expect.objectContaining({ productName: { fr: "Mug mug-c" } }) as object,
      },
    ]);
    expect(await expectLedgerMatchesValue()).toBe(4_523_633n);

    // Deux des cinq sont là : trois restent à expédier, et la commande ne s'annule plus.
    const toShip = await admin().get(`${PURCHASING}/to-ship`).query({ supplierId }).expect(200);
    expect(jsonBody<readonly { orderItemId: string; remaining: number }[]>(toShip)).toContainEqual(
      expect.objectContaining({ orderItemId: other.itemId, remaining: 3 }),
    );
    await admin().post(`${ORDERS}/${other.orderId}/cancel`).expect(409);
    await expect(
      ctx.prisma.folieShopPurchaseOrder.update({
        where: { id: other.orderId },
        data: { status: "cancelled" },
      }),
    ).rejects.toThrow(/ne s'annule plus/);
  });

  it("une commande annulée entre le rattachement et la validation ne reçoit rien", async () => {
    const { supplierId, warehouseId, receiptId, shipmentId } = await simpleReceipt();
    const owed = await mug(await category("tasses"), "mug-b");
    const other = await placedOrder(supplierId, warehouseId, {
      sku: owed,
      pieces: 5,
      unitPriceMinor: 200,
    });
    await count(receiptId, owed, 2);
    await admin()
      .put(`${RECEIPTS}/${receiptId}/unexpected/${owed}/order-item`)
      .send({ orderItemId: other.itemId })
      .expect(204);
    await admin().post(`${ORDERS}/${other.orderId}/cancel`).expect(204);
    const refused = await validate(receiptId).expect(409);
    expect(jsonBody<{ code: string }>(refused).code).toBe("folie_shop.receiving.order_cancelled");
    expect(await ctx.prisma.folieShopStockMovement.count()).toBe(0);
    const shipment = await admin().get(`${SHIPMENTS}/${shipmentId}`).expect(200);
    expect(jsonBody<object>(shipment)).toMatchObject({ status: "arrived" });
  });
});

describe("Folie Shop — les droits de la réception", () => {
  it("le dépôt compte et valide sans voir un montant ; la valeur ne compte pas", async () => {
    const { sku, receiptId } = await simpleReceipt();
    const role = (key: string, resource: string) =>
      admin()
        .post("/admin/staff-roles")
        .send({ key, label: key, grants: [{ resource, action: "write" }] })
        .expect(201);
    await role("depot", "folie_shop_stock");
    await role("direction", "folie_shop_stock_value");
    const keeper = await staffWithRole(ctx, "magasinier", "depot");
    const director = await staffWithRole(ctx, "directrice", "direction");

    await keeper.agent.get(`${VALUES}/${receiptId}`).expect(403);
    await keeper.agent
      .put(`${VALUES}/${receiptId}/rates/USD`)
      .send({ perEuro: "1.1", ratedOn: TODAY, source: "x" })
      .expect(403);
    await director.agent
      .post(`${RECEIPTS}/${receiptId}/scans`)
      .send({ scans: [{ scanId: "s-1", code: sku }] })
      .expect(403);
    await director.agent
      .put(`${VALUES}/${receiptId}/rates/USD`)
      .send({ perEuro: "1,10", ratedOn: TODAY, source: "BCE" })
      .expect(204);

    await keeper.agent
      .post(`${RECEIPTS}/${receiptId}/scans`)
      .send({ scans: [{ scanId: "s-1", code: sku }] })
      .expect(204);
    const seen = await keeper.agent.get(`${RECEIPTS}/${receiptId}`).expect(200);
    expect(JSON.stringify(seen.body)).not.toMatch(/price|cents|perEuro|value/i);
    await keeper.agent.post(`${RECEIPTS}/${receiptId}/validate`).expect(204);
    const valued = jsonBody<ValueView>(
      await director.agent.get(`${VALUES}/${receiptId}`).expect(200),
    );
    expect(valued.currencies).toMatchObject([{ code: "USD", rate: { perEuro: "1.1" } }]);
    // 4,50 $ ÷ 1,10.
    expect(valued.entered?.totalMillicents).toBe("409091");
    const journal = await ctx.prisma.activityEvent.findMany({
      where: { type: { startsWith: "folie_shop_stock" } },
    });
    expect(journal.length).toBeGreaterThan(0);
    expect(JSON.stringify(journal.map((event) => event.payload))).not.toMatch(/1[.,]1|409091/);
  });
});
