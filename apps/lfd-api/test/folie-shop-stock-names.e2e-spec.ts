/**
 * E2E de ce que les écrans du stock et des achats demandaient encore : le nom
 * des articles à côté du SKU, renommer et rouvrir un emplacement, l'expédié
 * par article, et les listes où choisir (`documentation/folie-shop/plan-stock.md`,
 * § 4.3, § 5.1–5.2, lot S7).
 *
 * Ce qu'aucun test unitaire ne peut prouver : le nom lu est celui du vrai
 * catalogue ; deux réouvertures ensemble ne font pas deux en-lignes ; qui n'a
 * que les achats lit les entrepôts.
 */
import { instantToLocal } from "@lfd/contracts";

import { MediaStore } from "../src/platform/storage/media-store.js";
import { staffWithRole } from "./delivery-driver-scene.js";
import { ADMIN_VERIFIER_OVERRIDE } from "./delivery-rounds-scene.js";
import { bootstrapE2e, jsonBody, type E2eContext } from "./e2e-harness.js";
import { PURCHASING, purchasingScene } from "./folie-shop-purchasing-scene.js";
import {
  COUNTS,
  LOCATIONS,
  messageOf,
  statuses,
  STOCK,
  STOCK_VALUE,
  stockScene,
  TRANSFERS,
} from "./folie-shop-stock-scene.js";
import { InMemoryMediaStore } from "./in-memory-media-store.js";

const TODAY = instantToLocal(new Date()).day;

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

const scene = stockScene(() => ctx);
const { admin, created, warehouse, shop, transit, online, addBin, stock, openCount } = scene;
const { supplier, skus, placedOrder, received } = purchasingScene(() => ctx);

const read = async <T>(path: string): Promise<T> =>
  jsonBody<T>(await admin().get(path).expect(200));
const post = (path: string) => admin().post(path);
const rename = (id: string, name: string) =>
  admin().patch(`${LOCATIONS}/${id}/name`).send({ name });
const stored = (id: string) =>
  ctx.prisma.folieShopStockLocation.findUniqueOrThrow({
    where: { id },
    select: { name: true, status: true },
  });

describe("Folie Shop — renommer et rouvrir un emplacement", () => {
  it("renomme, refuse un homonyme en service, et garde l'ancien nom au journal", async () => {
    const [lyon, bellecour] = [await warehouse(), await shop()];
    await rename(lyon.id, "Boutique BELLECOUR").expect(409);
    await rename(lyon.id, "  ").expect(400);
    await rename(lyon.id, "Dépôt de Vénissieux").expect(204);
    await rename(lyon.id, "Dépôt de Vénissieux").expect(204);
    expect((await stored(lyon.id)).name).toBe("Dépôt de Vénissieux");
    await post(`${LOCATIONS}/${bellecour.id}/archive`).expect(204);
    await rename(bellecour.id, "Autre").expect(409);
    const facts = await ctx.prisma.activityEvent.findMany({
      where: { type: { startsWith: "folie_shop_stock_location." } },
    });
    expect(facts).toMatchObject([
      {
        type: "folie_shop_stock_location.renamed",
        payload: { from: "Entrepôt de Lyon", to: "Dépôt de Vénissieux" },
      },
    ]);
  });

  it("rouvre une adresse, puis un entrepôt avant ce qu'il héberge", async () => {
    const lyon = await warehouse();
    const web = await online(lyon);
    const binId = await addBin(lyon.id, "A-01");
    const bin = `${LOCATIONS}/${lyon.id}/bins/${binId}`;
    await post(`${bin}/archive`).expect(204);
    expect(
      messageOf(await post(`${LOCATIONS}/${lyon.id}/bins`).send({ code: "a-01" }).expect(409)),
    ).toMatch(/rouvrez-la/);
    await post(`${bin}/reopen`).expect(204);
    await post(`${bin}/reopen`).expect(204);
    await stock({ id: lyon.id, bin: binId }, "TEE", 1);

    await post(`${bin}/archive`).expect(409);
    await ctx.prisma.folieShopStockLocation.updateMany({ data: { status: "archived" } });
    expect(messageOf(await post(`${LOCATIONS}/${web.id}/reopen`).expect(409))).toMatch(
      /Entrepôt de Lyon/,
    );
    await post(`${bin}/reopen`).expect(409);
    await post(`${LOCATIONS}/${lyon.id}/reopen`).expect(204);
    await post(`${LOCATIONS}/${web.id}/reopen`).expect(204);
    expect((await stored(web.id)).status).toBe("active");
  });

  it("deux en-lignes du même entrepôt rouverts ensemble : un seul passe", async () => {
    const lyon = await warehouse();
    const first = await online(lyon);
    await post(`${LOCATIONS}/${first.id}/archive`).expect(204);
    const second = await created(`${LOCATIONS}/online`, { name: "Web bis", hostId: lyon.id });
    await post(`${LOCATIONS}/${second}/archive`).expect(204);
    const both = [first.id, second].map((id) => post(`${LOCATIONS}/${id}/reopen`));
    expect(statuses(await Promise.all(both))).toEqual([204, 409]);
    expect(
      await ctx.prisma.folieShopStockLocation.count({
        where: { kind: "online", status: "active" },
      }),
    ).toBe(1);
  });
});

describe("Folie Shop — le nom de l'article à côté du SKU", () => {
  it("au stock et aux achats ; un SKU que le catalogue ignore rend `null`", async () => {
    const [supplierId, lyon, bellecour] = [await supplier(), await warehouse(), await shop()];
    await transit();
    const [sku = ""] = await skus(1);
    await stock(lyon, sku, 5);
    await stock(lyon, "FANTOME", 5);
    const article = { productName: { fr: expect.any(String) as string }, sizeCode: null };
    const named = expect.objectContaining({
      sku,
      article: expect.objectContaining(article) as object,
    }) as object;
    const unknown = expect.objectContaining({ sku: "FANTOME", article: null }) as object;

    expect(await read(`${STOCK}/items/${sku}`)).toEqual(named);
    expect(await read(`${STOCK}/items/FANTOME`)).toEqual(unknown);
    const held = await read<readonly object[]>(`${STOCK}/locations/${lyon.id}/items`);
    expect(held).toEqual([unknown, named]);

    const transferId = await created(TRANSFERS, {
      ...{ originLocationId: lyon.id, destinationLocationId: bellecour.id },
      expectedArrivalOn: null,
      lines: [sku, "FANTOME"].map((each) => ({ sku: each, quantity: 1 })),
    });
    const transfer = await read<{ lines: readonly object[] }>(`${TRANSFERS}/${transferId}`);
    expect(transfer.lines).toEqual(expect.arrayContaining([named, unknown]));
    const picking = await read<{ stops: readonly object[] }>(
      `${TRANSFERS}/${transferId}/picking-list`,
    );
    expect(picking.stops).toEqual(expect.arrayContaining([named, unknown]));
    const count = await read<{ lines: readonly object[] }>(`${COUNTS}/${await openCount(lyon.id)}`);
    expect(count.lines).toEqual(expect.arrayContaining([named, unknown]));

    // Une perte, puis une vente qui creuse un écart.
    await created(`${STOCK}/write-offs`, {
      ...{ locationId: lyon.id, reason: "damaged", note: null },
      lines: [{ binId: lyon.bin, sku, quantity: 1 }],
    });
    const [writeOff] = await read<readonly { lines: readonly object[] }[]>(`${STOCK}/write-offs`);
    expect(writeOff?.lines).toEqual([named]);

    const item = await placedOrder(supplierId, lyon.id, { sku, pieces: 5, unitPriceMinor: 450 });
    const order = await read<{ lines: readonly { items: readonly object[] }[] }>(
      `${PURCHASING}/orders/${item.orderId}`,
    );
    expect(order.lines[0]?.items).toEqual([named]);
    for (const list of ["incoming", `to-ship?supplierId=${supplierId}`]) {
      expect(await read(`${PURCHASING}/${list}`)).toEqual([named]);
    }
  });
});

describe("Folie Shop — le nom de l'article sur ce qui est arrivé", () => {
  it("réception, conteneur, retour, facture, ventes et écarts, valeurs comprises", async () => {
    const [supplierId, lyon, bellecour] = [await supplier(), await warehouse(), await shop()];
    const [sku = ""] = await skus(1);
    const item = await placedOrder(supplierId, lyon.id, { sku, pieces: 5, unitPriceMinor: 450 });
    const shipmentId = await received(lyon.id, [[item, 5]], { USD: "1.0832" });
    const article = expect.objectContaining({ productId: expect.any(String) as string }) as object;
    const named = [expect.objectContaining({ sku, article }) as object];
    const lines = async (path: string) => (await read<{ lines: readonly object[] }>(path)).lines;

    expect(await lines(`${PURCHASING}/shipments/${shipmentId}`)).toEqual(named);
    const [receipt] = await read<readonly { id: string }[]>(`${STOCK}/receipts?status=validated`);
    expect(await lines(`${STOCK}/receipts/${receipt?.id ?? ""}`)).toEqual(named);
    const entered = await read<{ entered: { lines: readonly object[] } }>(
      `${STOCK_VALUE}/receipts/${receipt?.id ?? ""}`,
    );
    expect(entered.entered.lines).toEqual(named);

    const returnId = await created(`${PURCHASING}/supplier-returns`, { supplierId, orderId: null });
    await admin()
      .put(`${PURCHASING}/supplier-returns/${returnId}/lines`)
      .send({ sku, pieces: 1, reason: "defect", locationId: lyon.id, binId: lyon.bin })
      .expect(204);
    expect(await lines(`${PURCHASING}/supplier-returns/${returnId}`)).toEqual(named);
    expect(await lines(`${PURCHASING}/supplier-return-values/${returnId}`)).toEqual(named);

    const invoiceId = await created(`${PURCHASING}/supplier-invoices`, {
      ...{ supplierId, number: "F-1", issuedOn: TODAY, currencyCode: "USD" },
    });
    await admin()
      .put(`${PURCHASING}/supplier-invoices/${invoiceId}/lines/${item.itemId}`)
      .send({ pieces: 5, unitPriceMinor: 450 })
      .expect(204);
    expect(await lines(`${PURCHASING}/supplier-invoices/${invoiceId}`)).toEqual(named);

    const salesId = await created(`${STOCK}/shop-sales`, {
      ...{ locationId: bellecour.id, soldOn: TODAY, supplement: false },
      lines: [{ sku, quantity: 2 }],
    });
    expect(await lines(`${STOCK}/shop-sales/${salesId}`)).toEqual(named);
    expect(await read(`${STOCK}/discrepancies`)).toEqual(named);
  });
});

describe("Folie Shop — ce que les achats lisent", () => {
  it("l'expédié de chaque article, sans les conteneurs annulés", async () => {
    const [supplierId, lyon] = [await supplier(), await warehouse()];
    const [sku = ""] = await skus(1);
    const item = await placedOrder(supplierId, lyon.id, { sku, pieces: 9, unitPriceMinor: 450 });
    const ship = async (reference: string, pieces: number) => {
      const id = await created(`${PURCHASING}/shipments`, {
        ...{ reference, carrier: null, destinationLocationId: lyon.id, expectedArrivalOn: null },
      });
      const path = `${PURCHASING}/shipments/${id}`;
      await admin().put(`${path}/lines/${item.itemId}`).send({ pieces }).expect(204);
      return path;
    };
    await ship("MSKU-1", 4);
    await post(`${await ship("MSKU-2", 3)}/cancel`).expect(204);
    const order = await read<{ lines: readonly { items: readonly object[] }[] }>(
      `${PURCHASING}/orders/${item.orderId}`,
    );
    expect(order.lines[0]?.items).toMatchObject([{ pieces: 9, shipped: 4, received: 0 }]);
  });

  it("les entrepôts en service et les devises, avec le seul droit des achats en lecture", async () => {
    const lyon = await warehouse();
    await shop();
    const grants = [{ resource: "folie_shop_purchasing", action: "read" }];
    const role = { key: "achats", label: "Achats", grants };
    await admin().post("/admin/staff-roles").send(role).expect(201);
    const buyer = (await staffWithRole(ctx, "acheteuse", "achats")).agent;
    await buyer.get(LOCATIONS).expect(403);
    expect(jsonBody(await buyer.get(`${PURCHASING}/warehouses`).expect(200))).toEqual([
      { id: lyon.id, name: "Entrepôt de Lyon" },
    ]);
    expect(jsonBody(await buyer.get(`${PURCHASING}/currencies`).expect(200))).toContainEqual({
      ...{ code: "JPY", exponent: 0 },
    });
  });
});
