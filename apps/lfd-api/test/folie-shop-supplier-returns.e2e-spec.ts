/**
 * E2E des **retours au fournisseur** de la Folie Shop — préparer, expédier,
 * solder par un avoir ou un refus (`documentation/folie-shop/plan-stock.md`,
 * § 4.8, § 9.2, § 9.3, lot S7).
 *
 * Ce que ces e2e éprouvent et qu'aucun test unitaire ne peut prouver : deux
 * expéditions lancées ensemble ne sortent les pièces qu'une fois ; une pièce
 * promise ne part pas ; deux retours croisés sur les mêmes articles ne
 * s'interbloquent pas ; un avoir ne solde qu'un retour, même saisi deux fois
 * ensemble ; la base fige un retour parti ; les achats n'y lisent aucun montant.
 *
 * Chaque scène finit par comparer la somme du registre à la valeur tenue.
 */
import { instantToLocal } from "@lfd/contracts";

import { MediaStore } from "../src/platform/storage/media-store.js";
import { staffWithRole } from "./delivery-driver-scene.js";
import { ADMIN_VERIFIER_OVERRIDE } from "./delivery-rounds-scene.js";
import { bootstrapE2e, jsonBody, type E2eContext } from "./e2e-harness.js";
import { purchasingScene, PURCHASING } from "./folie-shop-purchasing-scene.js";
import {
  messageOf,
  statuses,
  stockScene,
  type Agent,
  type Place,
} from "./folie-shop-stock-scene.js";
import { InMemoryMediaStore } from "./in-memory-media-store.js";

const RETURNS = `${PURCHASING}/supplier-returns`;
const VALUES = `${PURCHASING}/supplier-return-values`;
const TODAY = instantToLocal(new Date()).day;

interface ValueRead {
  readonly status: string;
  readonly shippedMillicents: string;
  readonly varianceMillicents: string | null;
  readonly lines: readonly { readonly sku: string; readonly valueMillicents: string | null }[];
  readonly credit: { readonly valueMillicents: string; readonly perEuroMicros: string } | null;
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

const scene = stockScene(() => ctx);
const { admin, created, warehouse, shop, stock, reserve, held, expectBooksBalanced } = scene;
const { supplier, skus, placedOrder } = purchasingScene(() => ctx);

type Line = readonly [Place, string, number];

const putLine = (id: string, [place, sku, pieces]: Line, agent: Agent = admin()) =>
  agent
    .put(`${RETURNS}/${id}/lines`)
    .send({ sku, pieces, reason: "defect", locationId: place.id, binId: place.bin });

/** Un retour en brouillon avec ses lignes ; son identifiant. */
async function prepared(supplierId: string, ...lines: readonly Line[]): Promise<string> {
  const id = await created(RETURNS, { supplierId, orderId: null });
  for (const line of lines) {
    await putLine(id, line).expect(204);
  }
  return id;
}

const ship = (id: string, agent: Agent = admin()) => agent.post(`${RETURNS}/${id}/ship`);
const refuse = (id: string, agent: Agent = admin()) =>
  agent.post(`${RETURNS}/${id}/refuse`).send({ reason: "hors délai, 7919 $ perdus" });
const credit = (id: string, amountMinor: number, number = "AV-001", agent: Agent = admin()) =>
  agent
    .post(`${VALUES}/${id}/credit`)
    .send({ number, issuedOn: TODAY, currencyCode: "USD", amountMinor, perEuro: "1,0832" });

const value = async (id: string): Promise<ValueRead> =>
  jsonBody<ValueRead>(await admin().get(`${VALUES}/${id}`).expect(200));
const exits = () =>
  ctx.prisma.folieShopStockMovement.findMany({
    where: { reason: "supplier_return" },
    orderBy: { itemRef: "asc" },
  });
const variances = () =>
  ctx.prisma.folieShopStockCostVariance.findMany({ orderBy: { itemRef: "asc" } });

/** Dix pièces à 1 000 001 millicentimes, et un retour de trois, parti. */
async function threeShipped(supplierId: string, place: Place, sku = "TEE") {
  await stock(place, sku, 10, 1_000_001n);
  const id = await prepared(supplierId, [place, sku, 3]);
  await ship(id).expect(204);
  return id;
}

describe("Folie Shop — un retour au fournisseur, du brouillon à l'avoir", () => {
  it("les pièces sortent au coût moyen, et l'écart se répartit au millicentime", async () => {
    const [supplierId, lyon, bellecour] = [await supplier(), await warehouse(), await shop()];
    await stock(lyon, "TEE", 10, 1_000_001n);
    await stock(bellecour, "CAP", 4, 70_003n);
    const id = await prepared(supplierId, [lyon, "TEE", 3], [bellecour, "CAP", 4]);
    const before = await expectBooksBalanced();
    await ship(id).expect(204);
    // Trois TEE sur dix, et les quatre CAP, qui emportent toute leur valeur.
    expect(await exits()).toMatchObject([
      { itemRef: "CAP", delta: -4, valueMillicents: -70_003n, sourceId: id },
      { itemRef: "TEE", delta: -3, valueMillicents: -300_000n, sourceId: id },
    ]);
    expect(await value(id)).toMatchObject({
      status: "shipped",
      shippedMillicents: "370003",
      varianceMillicents: null,
      lines: [
        { sku: "TEE", valueMillicents: "300000" },
        { sku: "CAP", valueMillicents: "70003" },
      ],
    });
    expect(await expectBooksBalanced()).toBe(before - 370_003n);

    await credit(id, 271).expect(204);
    // 2,71 $ ÷ 1,0832 = 250 185 ; il manque 119 818.
    expect(await value(id)).toMatchObject({
      status: "settled",
      credit: { valueMillicents: "250185", perEuroMicros: "1083200" },
      varianceMillicents: "119818",
    });
    const gaps = await variances();
    expect(gaps).toMatchObject([
      { itemRef: "CAP", amountMillicents: 22_669n, sourceType: "folie_shop_supplier_return" },
      { itemRef: "TEE", amountMillicents: 97_149n, sourceId: id },
    ]);
    expect(gaps.reduce((sum, row) => sum + row.amountMillicents, 0n)).toBe(119_818n);
    expect(await expectBooksBalanced()).toBe(before - 370_003n);
    await refuse(id).expect(409);
  });

  it("un avoir plus fort que la valeur donne un écart négatif, un refus perd toute la valeur", async () => {
    const [supplierId, place] = [await supplier(), await warehouse()];
    const first = await threeShipped(supplierId, place);
    await credit(first, 500).expect(204);
    // 5,00 $ ÷ 1,0832 = 461 595.
    expect((await value(first)).varianceMillicents).toBe(String(300_000 - 461_595));
    const second = await threeShipped(supplierId, place, "CAP");
    await refuse(second).expect(204);
    expect((await value(second)).varianceMillicents).toBe("300000");
    expect(await variances()).toMatchObject([
      { itemRef: "CAP", amountMillicents: 300_000n },
      { itemRef: "TEE", amountMillicents: -161_595n },
    ]);
    await expectBooksBalanced();
  });

  it("une pièce promise ne part pas : le refus nomme l'article et ce qui est libre", async () => {
    const [supplierId, place] = [await supplier(), await warehouse()];
    await stock(place, "TEE", 10);
    await reserve(place.id, "TEE", 8);
    const id = await prepared(supplierId, [place, "TEE", 3]);
    expect(messageOf(await ship(id).expect(409))).toMatch(/que 2 « TEE » .*Entrepôt de Lyon/);
    expect(await exits()).toEqual([]);
    await putLine(id, [place, "TEE", 2]).expect(204);
    await ship(id).expect(204);
    expect(await held(place.id, "TEE")).toEqual({ onHand: 8, reserved: 8 });
    await expectBooksBalanced();
  });

  it("cite sa commande d'origine, du même fournisseur et déjà passée", async () => {
    const [supplierId, place] = [await supplier(), await warehouse()];
    const [sku = ""] = await skus(1);
    const { orderId } = await placedOrder(supplierId, place.id, {
      ...{ sku, pieces: 10, unitPriceMinor: 450 },
    });
    const id = await created(RETURNS, { supplierId, orderId });
    const read = jsonBody<object>(await admin().get(`${RETURNS}/${id}`).expect(200));
    expect(read).toMatchObject({
      orderReference: expect.stringMatching(/^PO-/) as string,
      reference: expect.stringMatching(/^RF-\d{4}-0001$/) as string,
    });
    const other = await supplier("Osaka Print", "JPY");
    await expect(created(RETURNS, { supplierId: other, orderId })).rejects.toThrow(/409/);
  });

  it("un retour ouvert retient l'archivage du fournisseur, et se nomme", async () => {
    const [supplierId, place] = [await supplier(), await warehouse()];
    const archive = () => admin().post(`${PURCHASING}/suppliers/${supplierId}/archive`);
    const draft = await prepared(supplierId);
    expect(messageOf(await archive().expect(409))).toMatch(/RF-\d{4}-0001/);
    await admin().post(`${RETURNS}/${draft}/cancel`).expect(204);
    await admin().post(`${RETURNS}/${draft}/cancel`).expect(204);
    const shipped = await threeShipped(supplierId, place);
    expect(messageOf(await archive().expect(409))).toMatch(/RF-\d{4}-0002/);
    await refuse(shipped).expect(204);
    await archive().expect(204);
  });

  it("parti, la base le fige, lui, ses lignes et son avoir", async () => {
    const [supplierId, place] = [await supplier(), await warehouse()];
    const id = await threeShipped(supplierId, place);
    await putLine(id, [place, "TEE", 1]).expect(409);
    await admin().post(`${RETURNS}/${id}/cancel`).expect(409);
    const { folieShopSupplierReturn, folieShopSupplierReturnLine, folieShopSupplierCredit } =
      ctx.prisma;
    await expect(
      folieShopSupplierReturnLine.updateMany({ data: { valueMillicents: 1n } }),
    ).rejects.toThrow(/figées/);
    await expect(folieShopSupplierReturn.deleteMany()).rejects.toThrow();
    await expect(
      folieShopSupplierReturn.update({ where: { id }, data: { status: "draft", shippedAt: null } }),
    ).rejects.toThrow(/ne revient pas/);
    await credit(id, 100).expect(204);
    await expect(
      folieShopSupplierCredit.updateMany({ data: { valueMillicents: 1n } }),
    ).rejects.toThrow(/ne change pas/);
  });
});

describe("Folie Shop — les retours lancés ensemble", () => {
  it("deux expéditions du même retour : les pièces ne sortent qu'une fois", async () => {
    const [supplierId, place] = [await supplier(), await warehouse()];
    await stock(place, "TEE", 10);
    const id = await prepared(supplierId, [place, "TEE", 3]);
    expect(statuses(await Promise.all([ship(id), ship(id)]))).toEqual([204, 409]);
    expect(await exits()).toHaveLength(1);
    expect((await held(place.id, "TEE")).onHand).toBe(7);
    await expectBooksBalanced();
  });

  it("deux retours croisés sur les mêmes articles passent l'un après l'autre", async () => {
    const [supplierId, lyon, bellecour] = [await supplier(), await warehouse(), await shop()];
    for (const place of [lyon, bellecour]) {
      await stock(place, "CAP", 10);
      await stock(place, "TEE", 10);
    }
    const first = await prepared(supplierId, [lyon, "TEE", 6], [bellecour, "CAP", 6]);
    const second = await prepared(supplierId, [lyon, "CAP", 6], [bellecour, "TEE", 6]);
    const third = await prepared(supplierId, [bellecour, "CAP", 6], [lyon, "TEE", 2]);
    const results = await Promise.all([ship(first), ship(second), ship(third)]);
    // Le premier et le troisième se disputent les CAP de la boutique.
    expect(statuses(results)).toEqual([204, 204, 409]);
    await expectBooksBalanced();
  });

  it("le même avoir saisi ensemble sur deux retours n'en solde qu'un", async () => {
    const [supplierId, place] = [await supplier(), await warehouse()];
    const first = await threeShipped(supplierId, place);
    const second = await threeShipped(supplierId, place, "CAP");
    const both = [credit(first, 100, "AV-7"), credit(second, 100, "av-7")];
    expect(statuses(await Promise.all(both))).toEqual([204, 409]);
    expect(await variances()).toHaveLength(1);
    expect(await ctx.prisma.folieShopSupplierCredit.count()).toBe(1);
  });

  it("un avoir et un refus ensemble : un seul solde le retour", async () => {
    const [supplierId, place] = [await supplier(), await warehouse()];
    const id = await threeShipped(supplierId, place);
    expect(statuses(await Promise.all([credit(id, 100), refuse(id)]))).toEqual([204, 409]);
    expect(await variances()).toHaveLength(1);
    await expectBooksBalanced();
  });
});

describe("Folie Shop — les droits d'un retour", () => {
  it("les achats l'expédient sans voir un montant ; seule la valeur lit et saisit l'avoir", async () => {
    const [supplierId, place] = [await supplier(), await warehouse()];
    await stock(place, "TEE", 10, 7_919_003n);
    const id = await prepared(supplierId, [place, "TEE", 10]);
    for (const [key, resource] of [
      ["achats", "folie_shop_purchasing"],
      ["valeur", "folie_shop_stock_value"],
      ["depot", "folie_shop_stock"],
    ] as const) {
      const grants = [{ resource, action: "write" }];
      await admin().post("/admin/staff-roles").send({ key, label: key, grants }).expect(201);
    }
    const buyer = (await staffWithRole(ctx, "acheteuse", "achats")).agent;
    const director = (await staffWithRole(ctx, "directrice", "valeur")).agent;
    const keeper = (await staffWithRole(ctx, "magasinier", "depot")).agent;
    await keeper.get(RETURNS).expect(403);
    await ship(id, director).expect(403);
    await ship(id, buyer).expect(204);
    await buyer.get(`${VALUES}/${id}`).expect(403);
    await credit(id, 100, "AV-1", buyer).expect(403);
    await credit(id, 6_143, "AV-1", director).expect(204);
    const read = await buyer.get(`${RETURNS}/${id}`).expect(200);
    expect(jsonBody<object>(read)).toMatchObject({
      outcome: "credited",
      credit: { number: "AV-1", issuedOn: TODAY },
    });
    expect(JSON.stringify(jsonBody<object>(read))).not.toMatch(/7919003|6143|illicents/);
    const facts = await ctx.prisma.activityEvent.findMany({
      where: { type: { startsWith: "folie_shop_supplier_return." } },
    });
    expect(facts.map((fact) => fact.type).sort()).toEqual([
      "folie_shop_supplier_return.credited",
      "folie_shop_supplier_return.drafted",
      "folie_shop_supplier_return.line_set",
      "folie_shop_supplier_return.shipped",
    ]);
    expect(JSON.stringify(facts.map((fact) => fact.payload))).not.toMatch(/7919003|6143/);
  });
});
