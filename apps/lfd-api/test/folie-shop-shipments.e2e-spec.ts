/**
 * E2E des **conteneurs de la Folie Shop** — contenu, dates, frais d'approche,
 * liste de colisage, à venir, balayage des retards
 * (`documentation/folie-shop/plan-stock.md`, § 4.3–4.5, § 5.5, lot S4), et la
 * course entre l'archivage d'un fournisseur et un brouillon de commande.
 *
 * Ce que ces e2e éprouvent et qu'aucun test unitaire ne peut prouver : les
 * verrous de ligne sous des gestes lancés en parallèle ; les déclencheurs qui
 * refusent ce que le domaine refuse ; l'avis unique par retard ; le frais
 * lisible sous le seul droit de la valeur ; le fichier d'origine relu du
 * stockage.
 */
import { addDays, instantToLocal } from "@lfd/contracts";

import { workbookBytes } from "../src/folie-shop/purchasing/packing-list/infrastructure/documents/__tests__/workbook-fixtures.js";
import { IncomingSupplyReader } from "../src/folie-shop/purchasing/channels/index.js";
import { MediaStore } from "../src/platform/storage/media-store.js";
import { staffWithRole } from "./delivery-driver-scene.js";
import { ADMIN_VERIFIER_OVERRIDE } from "./delivery-rounds-scene.js";
import { bootstrapE2e, jsonBody, type E2eContext } from "./e2e-harness.js";
import { shelfScene } from "./folie-shop-shelf-scene.js";
import { InMemoryMediaStore } from "./in-memory-media-store.js";
import { INTENT_KEY, freshIntent } from "./intent-key.js";
import { TEST_RECOMPUTE_TOKEN } from "./setup-env.js";

const PURCHASING = "/folie-shop/admin/purchasing";
const SUPPLIERS = `${PURCHASING}/suppliers`;
const ORDERS = `${PURCHASING}/orders`;
const SHIPMENTS = `${PURCHASING}/shipments`;
const COSTS = `${PURCHASING}/shipment-costs`;
const SWEEP = "/folie-shop/admin/shipments/lateness-sweep";
const TODAY = instantToLocal(new Date()).day;
const ORDER_ARRIVAL = addDays(TODAY, 60);

interface Created {
  readonly id: string;
}
interface Placed {
  readonly orderId: string;
  readonly lineId: string;
  readonly itemId: string;
}
interface ShipmentView {
  readonly status: string;
  readonly late: boolean;
  readonly pieces: number;
  readonly lines: readonly { readonly orderItemId: string; readonly pieces: number }[];
  readonly packingLists: readonly {
    readonly id: string;
    readonly cartons: readonly {
      readonly number: string;
      readonly lines: readonly { readonly sku: string; readonly pieces: number }[];
    }[];
  }[];
}
interface Preview {
  readonly headers: readonly string[];
  readonly columns: object | null;
  readonly confirmable: boolean;
  readonly rows: readonly { readonly line: number; readonly problem: string | null }[];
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

const supplier = () =>
  created(SUPPLIERS, {
    name: "Atelier Ningbo",
    countryCode: "CN",
    contact: null,
    currencyCode: "USD",
    manufacturingLeadDays: 30,
    transitLeadDays: 40,
  });

const warehouse = (name = "Entrepôt de Lyon") =>
  created("/folie-shop/admin/stock/locations", { kind: "warehouse", name });

async function mugSku(): Promise<string> {
  const mug = await onlineMug(await category("mugs"), "mug-a", 1000);
  return mug.variants[0]?.sku ?? "";
}

async function placedOrder(
  supplierId: string,
  warehouseId: string,
  sku: string,
  pieces: number,
): Promise<Placed> {
  const orderId = await created(ORDERS, {
    supplierId,
    destinationLocationId: warehouseId,
    estimatedArrivalOn: ORDER_ARRIVAL,
    supplierReference: null,
  });
  const lineId = await created(`${ORDERS}/${orderId}/lines/pieces`, { sku, pieces });
  await admin()
    .put(`${PURCHASING}/order-prices/${orderId}/lines/${lineId}`)
    .send({ unitPriceMinor: 450 })
    .expect(204);
  await admin().post(`${ORDERS}/${orderId}/place`).expect(204);
  const order = jsonBody<{ lines: readonly { items: readonly Created[] }[] }>(
    await admin().get(`${ORDERS}/${orderId}`).expect(200),
  );
  return { orderId, lineId, itemId: order.lines[0]?.items[0]?.id ?? "" };
}

const shipment = (warehouseId: string, reference = "MSKU-1", expectedArrivalOn?: string) =>
  created(SHIPMENTS, {
    reference,
    carrier: "Maersk",
    destinationLocationId: warehouseId,
    expectedArrivalOn: expectedArrivalOn ?? null,
  });

const setLine = (shipmentId: string, itemId: string, pieces: number) =>
  admin().put(`${SHIPMENTS}/${shipmentId}/lines/${itemId}`).send({ pieces });

async function readShipment(id: string): Promise<ShipmentView> {
  return jsonBody<ShipmentView>(await admin().get(`${SHIPMENTS}/${id}`).expect(200));
}

/** Un fournisseur, un entrepôt, un mug commandé à `pieces` exemplaires. */
async function scene(pieces = 100) {
  const [supplierId, warehouseId, sku] = [await supplier(), await warehouse(), await mugSku()];
  return {
    supplierId,
    warehouseId,
    sku,
    ...(await placedOrder(supplierId, warehouseId, sku, pieces)),
  };
}

describe("Folie Shop — archiver un fournisseur pendant qu'on lui commande", () => {
  /**
   * Régression : l'archivage lisait les commandes ouvertes sans verrou, et un
   * brouillon né entre la lecture et l'écriture laissait un fournisseur
   * archivé avec une commande ouverte.
   */
  it("un brouillon en cours d'écriture fait attendre puis refuser l'archivage", async () => {
    const [supplierId, warehouseId] = [await supplier(), await warehouse()];
    const draft = {
      id: "po-race",
      reference: "PO-2000-9999",
      supplierId,
      currencyCode: "USD",
      destinationLocationId: warehouseId,
      estimatedArrivalOn: new Date(`${ORDER_ARRIVAL}T00:00:00.000Z`),
      draftedAt: new Date(),
    };
    const archive = await ctx.prisma.$transaction(async (tx) => {
      // Ce que fait le brouillon : le verrou du fournisseur, puis la commande.
      await tx.$queryRaw`SELECT "id" FROM "folie_shop"."supplier" WHERE "id" = ${supplierId} FOR UPDATE`;
      const pending = Promise.resolve(admin().post(`${SUPPLIERS}/${supplierId}/archive`));
      await waitForBlockedQuery();
      await tx.folieShopPurchaseOrder.create({ data: draft });
      return { pending };
    });
    const response = await archive.pending;
    expect(response.status).toBe(409);
    const row = await ctx.prisma.folieShopSupplier.findUniqueOrThrow({ where: { id: supplierId } });
    expect(row.status).toBe("active");
  });

  it("lancés ensemble, un seul des deux passe", async () => {
    const [supplierId, warehouseId] = [await supplier(), await warehouse()];
    const [archived, drafted] = await Promise.all([
      admin().post(`${SUPPLIERS}/${supplierId}/archive`),
      admin().post(ORDERS).set(INTENT_KEY, freshIntent()).send({
        supplierId,
        destinationLocationId: warehouseId,
        estimatedArrivalOn: null,
        supplierReference: null,
      }),
    ]);
    expect([archived.status === 204, drafted.status === 201].filter(Boolean)).toHaveLength(1);
  });
});

/** Attend qu'une requête de cette base soit retenue par un verrou (ou renonce après une seconde). */
async function waitForBlockedQuery(): Promise<void> {
  for (let attempt = 0; attempt < 40; attempt += 1) {
    const [row] = await ctx.prisma.$queryRaw<{ blocked: bigint }[]>`
      SELECT count(*) AS blocked FROM pg_stat_activity
       WHERE datname = current_database() AND wait_event_type = 'Lock'`;
    if (row !== undefined && row.blocked > 0n) return;
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
}

describe("Folie Shop — le contenu d'un conteneur", () => {
  it("deux conteneurs lancés ensemble ne se partagent pas deux fois le même reste", async () => {
    const { warehouseId, itemId } = await scene(100);
    const ids = [await shipment(warehouseId, "MSKU-1"), await shipment(warehouseId, "MSKU-2")];
    const responses = await Promise.all(ids.map((id) => setLine(id, itemId, 60)));
    expect(responses.map((response) => response.status).sort()).toEqual([204, 409]);
  });

  it("une réduction et une mise en conteneur lancées ensemble ne se contredisent pas", async () => {
    const { warehouseId, orderId, lineId, itemId, sku } = await scene(100);
    const id = await shipment(warehouseId);
    await Promise.all([
      setLine(id, itemId, 90),
      admin().patch(`${ORDERS}/${orderId}/lines/${lineId}/pieces`).send({ sku, pieces: 50 }),
    ]);
    const item = await ctx.prisma.folieShopPurchaseOrderItem.findUniqueOrThrow({
      where: { id: itemId },
    });
    expect(item.pieces).toBeGreaterThanOrEqual((await readShipment(id)).pieces);
  });

  it("réduit une commande passée jusqu'à l'expédié, et la base refuse le reste", async () => {
    const { warehouseId, orderId, lineId, itemId, sku } = await scene(100);
    await setLine(await shipment(warehouseId), itemId, 40).expect(204);
    const reduce = (pieces: number) =>
      admin().patch(`${ORDERS}/${orderId}/lines/${lineId}/pieces`).send({ sku, pieces });
    await reduce(80).expect(204);
    await reduce(80).expect(204);
    await reduce(81).expect(409);
    const below = await reduce(39).expect(409);
    expect(jsonBody<{ code: string }>(below).code).toBe(
      "folie_shop.purchase_order.line_below_shipped",
    );
    const write = (pieces: number) =>
      ctx.prisma.folieShopPurchaseOrderItem.update({ where: { id: itemId }, data: { pieces } });
    await expect(write(39)).rejects.toThrow(/déjà en conteneur/);
    await expect(write(90)).rejects.toThrow(/figées/);
    await expect(
      ctx.prisma.folieShopShipmentLine.updateMany({
        where: { orderItemId: itemId },
        data: { pieces: 81 },
      }),
    ).rejects.toThrow(/reste à expédier/);
  });

  it("une commande emportée ne s'annule pas, sauf conteneur annulé ; perdu, il rend ses pièces", async () => {
    const { warehouseId, orderId, itemId } = await scene(100);
    const lost = await shipment(warehouseId, "MSKU-LOST");
    await setLine(lost, itemId, 100).expect(204);
    const refused = await admin().post(`${ORDERS}/${orderId}/cancel`).expect(409);
    expect(jsonBody<{ message: string }>(refused).message).toContain("MSKU-LOST");
    await expect(
      ctx.prisma.folieShopPurchaseOrder.update({
        where: { id: orderId },
        data: { status: "cancelled" },
      }),
    ).rejects.toThrow(/ne s'annule plus/);

    const next = await shipment(warehouseId, "MSKU-2");
    await setLine(next, itemId, 1).expect(409);
    await admin().post(`${SHIPMENTS}/${lost}/depart`).send({ departedOn: TODAY }).expect(204);
    await admin().post(`${SHIPMENTS}/${lost}/lost`).expect(204);
    await setLine(next, itemId, 100).expect(204);

    await admin().post(`${SHIPMENTS}/${next}/cancel`).expect(204);
    await admin().post(`${ORDERS}/${orderId}/cancel`).expect(204);
  });

  it("le contenu se fige à l'arrivée, en base aussi", async () => {
    const { warehouseId, itemId } = await scene(100);
    const id = await shipment(warehouseId);
    await setLine(id, itemId, 40).expect(204);
    await admin().post(`${SHIPMENTS}/${id}/depart`).send({ departedOn: TODAY }).expect(204);
    await admin().post(`${SHIPMENTS}/${id}/arrive`).send({ arrivedOn: TODAY }).expect(204);
    await setLine(id, itemId, 30).expect(409);
    await expect(
      ctx.prisma.folieShopShipmentLine.deleteMany({ where: { shipmentId: id } }),
    ).rejects.toThrow(/figé/);
    expect(await readShipment(id)).toMatchObject({ status: "arrived", pieces: 40 });
  });
});

describe("Folie Shop — l'à venir", () => {
  it("partage la commande entre le conteneur et son reste, chacun vers son entrepôt", async () => {
    const { warehouseId, itemId, sku } = await scene(100);
    const porto = await warehouse("Entrepôt de Porto");
    const eta = addDays(TODAY, 20);
    const id = await shipment(porto, "MSKU-1", eta);
    await setLine(id, itemId, 40).expect(204);

    const reader = ctx.app.get(IncomingSupplyReader);
    const incoming = (await reader.incomingOf([sku, "INCONNU"])).get(sku);
    expect(incoming).toMatchObject([
      { warehouseId: porto, pieces: 40, expectedOn: eta, source: { kind: "shipment", id } },
      { warehouseId, pieces: 60, expectedOn: ORDER_ARRIVAL, source: { kind: "order" } },
    ]);
    const board = await admin().get(`${PURCHASING}/incoming`).expect(200);
    const article = expect.objectContaining({ sizeCode: null, colourName: null }) as object;
    expect(jsonBody<readonly unknown[]>(board)).toEqual(
      incoming?.map((arrival) => ({ ...arrival, article })),
    );
  });

  it("une commande soldée ne laisse à venir que ce qui est en conteneur", async () => {
    const { supplierId, warehouseId, orderId, itemId, sku } = await scene(100);
    await setLine(await shipment(warehouseId), itemId, 40).expect(204);
    const toShip = await admin().get(`${PURCHASING}/to-ship`).query({ supplierId }).expect(200);
    expect(jsonBody<readonly object[]>(toShip)).toMatchObject([
      { orderItemId: itemId, remaining: 60 },
    ]);
    await admin().post(`${ORDERS}/${orderId}/close`).expect(204);
    const incoming = await ctx.app.get(IncomingSupplyReader).incomingOf([sku]);
    expect(incoming.get(sku)?.map((supply) => supply.pieces)).toEqual([40]);
  });
});

describe("Folie Shop — les frais d'approche", () => {
  it("se lisent avec le droit de la valeur seulement, se retirent sans s'effacer", async () => {
    const id = await shipment(await warehouse());
    const cost = { kind: "freight", amountCents: 125_000, invoiceReference: "FRET-77" };
    const costId = await created(`${COSTS}/${id}`, cost);
    await created(`${COSTS}/${id}`, { ...cost, kind: "customs_duty", amountCents: 48_200 });
    expect(jsonBody<object>(await admin().get(`${COSTS}/${id}`).expect(200))).toMatchObject({
      totalCents: 173_200,
      costs: [{ allocation: "value" }, { allocation: "value" }],
    });

    await admin()
      .post("/admin/staff-roles")
      .send({
        key: "achats",
        label: "Achats, sans la valeur",
        grants: [{ resource: "folie_shop_purchasing", action: "write" }],
      })
      .expect(201);
    const buyer = await staffWithRole(ctx, "acheteur", "achats");
    const seen = await buyer.agent.get(`${SHIPMENTS}/${id}`).expect(200);
    expect(JSON.stringify(seen.body)).not.toMatch(/cost|cents/i);
    await buyer.agent.get(`${COSTS}/${id}`).expect(403);

    await admin().post(`${COSTS}/${id}/${costId}/withdraw`).expect(204);
    await admin().post(`${COSTS}/${id}/${costId}/withdraw`).expect(204);
    const left = await admin().get(`${COSTS}/${id}`).expect(200);
    expect(jsonBody<{ totalCents: number }>(left).totalCents).toBe(48_200);
    await expect(
      ctx.prisma.folieShopLandedCost.update({ where: { id: costId }, data: { amountCents: 1 } }),
    ).rejects.toThrow(/ne change pas/);
    expect(await ctx.prisma.folieShopLandedCost.count({ where: { shipmentId: id } })).toBe(2);
  });
});

describe("Folie Shop — la liste de colisage", () => {
  const COLUMNS = { carton: "CTN", pieces: "QTY", code: "SKU" };
  const send = (path: string, file: string | Buffer, request: object) =>
    admin()
      .post(path)
      .set(INTENT_KEY, freshIntent())
      .attach("file", Buffer.from(file), "ningbo.csv")
      .field("request", JSON.stringify(request));

  it("montre l'aperçu sans rien écrire, puis charge, garde le fichier, et se remplace", async () => {
    const { supplierId, warehouseId, sku } = await scene(100);
    const id = await shipment(warehouseId);
    const lists = `${SHIPMENTS}/${id}/packing-lists`;
    const csv = `CTN,SKU,QTY\nC1,${sku},30\nC2,${sku},20\nTOTAL,,50\n`;

    const blind = await send(`${lists}/preview`, csv, { supplierId }).expect(200);
    expect(jsonBody<Preview>(blind)).toMatchObject({
      headers: ["CTN", "SKU", "QTY"],
      columns: null,
      confirmable: false,
    });
    const preview = await send(`${lists}/preview`, csv, { supplierId, columns: COLUMNS }).expect(
      200,
    );
    expect(jsonBody<Preview>(preview).rows.map((row) => row.problem)).toEqual([
      null,
      null,
      "article_unknown",
    ]);
    await send(lists, csv, { supplierId, columns: COLUMNS }).expect(409);
    expect((await readShipment(id)).pieces).toBe(0);

    const request = { supplierId, columns: COLUMNS, corrections: [{ line: 4, discarded: true }] };
    const listId = jsonBody<Created>(await send(lists, csv, request).expect(201)).id;
    const loaded = await readShipment(id);
    expect(loaded.pieces).toBe(50);
    expect(loaded.packingLists).toMatchObject([
      {
        id: listId,
        cartons: [
          { number: "C1", lines: [{ sku, pieces: 30 }] },
          { number: "C2", lines: [{ sku, pieces: 20 }] },
        ],
      },
    ]);
    const file = await admin().get(`${lists}/${listId}/file`).expect(200);
    expect(file.text).toBe(csv);

    // Les colonnes sont retenues : le second envoi ne les redit pas.
    const corrected = `CTN,SKU,QTY\nC1,${sku},100\n`;
    const next = jsonBody<Created>(await send(lists, corrected, { supplierId }).expect(201)).id;
    const replaced = await readShipment(id);
    expect(replaced.pieces).toBe(100);
    expect(replaced.packingLists.map((list) => list.id)).toEqual([next]);
    expect(await ctx.prisma.folieShopPackingList.count({ where: { shipmentId: id } })).toBe(2);
    await expect(
      ctx.prisma.folieShopPackingCarton.updateMany({ data: { number: "X" } }),
    ).rejects.toThrow(/ne change pas/);
  });

  it("lit un classeur Excel : sa feuille, ses en-têtes sous un logo, un carton fusionné", async () => {
    const { supplierId, warehouseId, sku } = await scene(100);
    const id = await shipment(warehouseId);
    const lists = `${SHIPMENTS}/${id}/packing-lists`;
    const file = await workbookBytes((cover, workbook) => {
      cover.addRows([["Ningbo Textile Co."], ["Packing list"]]);
      const sheet = workbook.addWorksheet("Cartons");
      sheet.getCell("A1").value = "Ningbo Textile Co.";
      sheet.getRow(3).values = ["CTN", "SKU", "QTY"];
      sheet.getRow(4).values = ["C1", sku, 30];
      sheet.getRow(5).values = [null, sku, { formula: "10*2", result: 20 }];
      sheet.mergeCells("A4:A5");
    });
    const blind = await send(`${lists}/preview`, file, { supplierId }).expect(200);
    expect(jsonBody<Preview>(blind)).toMatchObject({
      sheets: ["Packing", "Cartons"],
      sheet: "Packing",
      columns: null,
    });
    const where = { supplierId, sheet: "Cartons", headerLine: 3, columns: COLUMNS };
    const preview = await send(`${lists}/preview`, file, where).expect(200);
    expect(jsonBody<Preview>(preview)).toMatchObject({ headerLine: 3, confirmable: true });

    const listId = jsonBody<Created>(await send(lists, file, where).expect(201)).id;
    const loaded = await readShipment(id);
    expect(loaded.pieces).toBe(50);
    expect(loaded.packingLists).toMatchObject([
      { cartons: [{ number: "C1", lines: [{ sku, pieces: 50 }] }] },
    ]);
    const kept = await admin().get(`${lists}/${listId}/file`).responseType("blob").expect(200);
    expect(kept.headers["content-type"]).toBe(
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    );
    expect(Buffer.isBuffer(kept.body) && kept.body.equals(file)).toBe(true);

    const broken = await send(`${lists}/preview`, file.subarray(0, 900), { supplierId }).expect(
      400,
    );
    expect(jsonBody<{ code: string }>(broken).code).toBe("folie_shop.packing_list.unreadable");
  });
});

describe("Folie Shop — le balayage des retards", () => {
  const sweep = async () => {
    const response = await ctx
      .http()
      .post(SWEEP)
      .set("x-lfc-recompute-token", TEST_RECOMPUTE_TOKEN)
      .expect(200);
    return jsonBody<{ noticed: number }>(response).noticed;
  };
  const notices = () =>
    ctx.prisma.staffNotification.count({ where: { kind: "folie_shop.shipment_late" } });

  it("sonne une fois par conteneur et par date prévue, même lancé deux fois ensemble", async () => {
    const warehouseId = await warehouse();
    const late = await shipment(warehouseId, "MSKU-LATE", addDays(TODAY, -3));
    await shipment(warehouseId, "MSKU-TODAY", TODAY);
    const cancelled = await shipment(warehouseId, "MSKU-CANCELLED", addDays(TODAY, -3));
    await admin().post(`${SHIPMENTS}/${cancelled}/cancel`).expect(204);

    const counts = await Promise.all([sweep(), sweep()]);
    expect(counts.reduce((sum, count) => sum + count, 0)).toBe(1);
    expect(await sweep()).toBe(0);
    expect(await notices()).toBe(1);
    expect((await readShipment(late)).late).toBe(true);

    await admin()
      .patch(`${SHIPMENTS}/${late}/expected-arrival`)
      .send({ expectedArrivalOn: addDays(TODAY, -1) })
      .expect(204);
    expect(await sweep()).toBe(1);
    expect(await notices()).toBe(2);
  });

  it("refuse un appel sans le jeton de la machine", async () => {
    await ctx.http().post(SWEEP).expect(401);
  });
});
