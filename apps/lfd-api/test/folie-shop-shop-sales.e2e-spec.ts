/**
 * E2E des **ventes de boutique saisies, de leurs écarts, et du stock face au
 * catalogue** de la Folie Shop (`documentation/folie-shop/plan-stock.md`,
 * § 8, § 12, lot S6).
 *
 * Ce que ces e2e éprouvent et qu'aucun test unitaire ne peut prouver : une
 * vente au-delà du physique ne fait jamais descendre un solde sous zéro, et
 * l'inventaire qui suit ferme son écart ; deux lots du même jour lancés
 * ensemble n'en laissent qu'un ; deux compléments croisés n'ouvrent qu'un
 * écart par article ; les faits du catalogue arrivent à la boîte d'envoi avec
 * l'état.
 */
import { addDays, instantToLocal } from "@lfd/contracts";

import { MediaStore } from "../src/platform/storage/media-store.js";
import { ADMIN_VERIFIER_OVERRIDE } from "./delivery-rounds-scene.js";
import { bootstrapE2e, jsonBody, type E2eContext } from "./e2e-harness.js";
import { PRODUCTS, shelfScene } from "./folie-shop-shelf-scene.js";
import { messageOf, statuses, STOCK, stockScene } from "./folie-shop-stock-scene.js";
import { InMemoryMediaStore } from "./in-memory-media-store.js";
import { INTENT_KEY, freshIntent } from "./intent-key.js";

const SALES = `${STOCK}/shop-sales`;
const DISCREPANCIES = `${STOCK}/discrepancies`;
const HIGH_THRESHOLD_CENTS = 1_000_000;
const TODAY = instantToLocal(new Date()).day;
const YESTERDAY = addDays(TODAY, -1);

interface SalesRead {
  readonly lines: readonly object[];
  readonly releasedHolders: readonly string[];
}
interface DiscrepancyRead {
  readonly sku: string;
  readonly pieces: number;
  readonly locationId: string;
  readonly origins: readonly object[];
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

const { category, onlineMug, onlineTee, wardrobe } = shelfScene(() => ctx);
const scene = stockScene(() => ctx);
const { admin, warehouse, shop, addBin, stock, prepared, counted, finish } = scene;
const { threshold, held, expectBooksBalanced, transferStatus, created, openCount } = scene;

/** Deux mugs en ligne, dans l'ordre de leurs SKU. */
async function mugs(): Promise<readonly [string, string]> {
  const categoryId = await category("mugs");
  const skuOf = async (slug: string) =>
    (await onlineMug(categoryId, slug, 1000)).variants[0]?.sku ?? "";
  const [a = "", b = ""] = [await skuOf("mug-a"), await skuOf("mug-b")].sort();
  return [a, b];
}

const record = (
  locationId: string,
  lines: Readonly<Record<string, number>>,
  extra: { readonly soldOn?: string; readonly supplement?: boolean; readonly key?: string } = {},
) =>
  admin()
    .post(SALES)
    .set(INTENT_KEY, extra.key ?? freshIntent())
    .send({
      locationId,
      soldOn: extra.soldOn ?? YESTERDAY,
      supplement: extra.supplement ?? false,
      lines: Object.entries(lines).map(([sku, quantity]) => ({ sku, quantity })),
    });

const readSales = async (response: Parameters<typeof jsonBody>[0]): Promise<SalesRead> => {
  const { id } = jsonBody<{ id: string }>(response);
  return jsonBody<SalesRead>(await admin().get(`${SALES}/${id}`).expect(200));
};

const discrepancies = async (): Promise<readonly DiscrepancyRead[]> =>
  jsonBody<readonly DiscrepancyRead[]>(await admin().get(DISCREPANCIES).expect(200));

describe("Folie Shop — les ventes d'une boutique", () => {
  it("sortent de GENERAL puis des adresses, et l'excédent ouvre un écart qu'un inventaire ferme", async () => {
    const bellecour = await shop();
    await threshold(HIGH_THRESHOLD_CENTS);
    const [mug, cup] = await mugs();
    const aisle = await addBin(bellecour.id, "A-1");
    await stock(bellecour, mug, 2);
    await stock({ id: bellecour.id, bin: aisle }, mug, 3);

    const sold = await readSales(await record(bellecour.id, { [mug]: 4, [cup]: 2 }).expect(201));
    const article = expect.objectContaining({ sizeCode: null, colourName: null }) as object;
    expect(sold.lines).toEqual([
      { sku: mug, quantity: 4, posted: 4, missing: 0, article, components: [] },
      { sku: cup, quantity: 2, posted: 0, missing: 2, article, components: [] },
    ]);
    const exits = await ctx.prisma.folieShopStockMovement.findMany({
      where: { reason: "shop_sales" },
      orderBy: { delta: "asc" },
    });
    expect(new Map(exits.map((row) => [row.binId, row.delta]))).toEqual(
      new Map([
        [bellecour.bin, -2],
        [aisle, -2],
      ]),
    );
    await expectBooksBalanced();

    await record(bellecour.id, { [mug]: 3 }, { supplement: true }).expect(201);
    expect((await held(bellecour.id, mug)).onHand).toBe(0);
    expect(await discrepancies()).toMatchObject([
      { sku: mug, pieces: 2, origins: [{ soldOn: YESTERDAY, pieces: 2 }] },
      { sku: cup, pieces: 2 },
    ]);

    const countId = await created(`${DISCREPANCIES}/count`, { locationId: bellecour.id });
    await counted(countId, bellecour.bin, mug, 1).expect(204);
    await counted(countId, bellecour.bin, cup, 0).expect(204);
    await finish(countId).expect(204);
    expect(await discrepancies()).toEqual([]);
    expect((await held(bellecour.id, mug)).onHand).toBe(1);
    const closed = await ctx.prisma.activityEvent.count({
      where: { type: "folie_shop_stock_discrepancy.closed" },
    });
    expect(closed).toBe(2);
    await expectBooksBalanced();
  });

  it("un inventaire compté avant la vente, ou d'une seule adresse, ne ferme pas l'écart", async () => {
    const bellecour = await shop();
    await threshold(HIGH_THRESHOLD_CENTS);
    const [mug] = await mugs();
    await addBin(bellecour.id, "A-1");
    const early = await openCount(bellecour.id, { kind: "items", skus: [mug] });
    await counted(early, bellecour.bin, mug, 0).expect(204);
    await record(bellecour.id, { [mug]: 1 }).expect(201);
    await finish(early).expect(204);
    expect(await discrepancies()).toHaveLength(1);

    const partial = await openCount(bellecour.id, { kind: "bins", binIds: [bellecour.bin] });
    await finish(partial).expect(204);
    expect(await discrepancies()).toHaveLength(1);

    await finish(await openCount(bellecour.id)).expect(204);
    expect(await discrepancies()).toEqual([]);
  });

  it("un jour ne se saisit qu'une fois, sauf complément ; la même intention ne compte pas deux fois", async () => {
    const bellecour = await shop();
    const [mug] = await mugs();
    await stock(bellecour, mug, 9);
    const key = freshIntent();
    const first = await record(bellecour.id, { [mug]: 1 }, { key }).expect(201);
    const replay = await record(bellecour.id, { [mug]: 1 }, { key }).expect(201);
    expect(jsonBody<object>(replay)).toEqual(jsonBody<object>(first));
    expect(messageOf(await record(bellecour.id, { [mug]: 1 }).expect(409))).toContain("complément");
    await record(bellecour.id, { [mug]: 1 }, { supplement: true }).expect(201);
    expect((await held(bellecour.id, mug)).onHand).toBe(7);

    const together = await Promise.all([
      record(bellecour.id, { [mug]: 1 }, { soldOn: TODAY }),
      record(bellecour.id, { [mug]: 1 }, { soldOn: TODAY }),
    ]);
    expect(statuses(together)).toEqual([201, 409]);
    expect((await held(bellecour.id, mug)).onHand).toBe(6);
    await expectBooksBalanced();
  });

  it("deux compléments croisés, au-delà du physique : un seul écart par article", async () => {
    const bellecour = await shop();
    const [mug, cup] = await mugs();
    await stock(bellecour, mug, 1);
    const together = await Promise.all([
      record(bellecour.id, { [mug]: 2, [cup]: 1 }, { supplement: true }),
      record(bellecour.id, { [cup]: 2, [mug]: 1 }, { supplement: true }),
    ]);
    expect(statuses(together)).toEqual([201, 201]);
    expect((await discrepancies()).map((row) => [row.sku, row.pieces])).toEqual([
      [mug, 2],
      [cup, 3],
    ]);
    await expectBooksBalanced();
  });

  it("une pièce promise et déjà vendue : le transfert revient au brouillon", async () => {
    const [bellecour, lyon] = [await shop(), await warehouse()];
    const [mug] = await mugs();
    await stock(bellecour, mug, 5);
    const id = await prepared(bellecour, lyon, { [mug]: 3 }, true);
    const sold = await readSales(await record(bellecour.id, { [mug]: 4 }).expect(201));
    expect(sold.releasedHolders).toEqual([expect.stringMatching(/^TR-/)]);
    expect(await transferStatus(id)).toBe("draft");
    expect(await held(bellecour.id, mug)).toEqual({ onHand: 1, reserved: 0 });
    await expectBooksBalanced();
  });

  it("refuse un SKU inconnu, un jour à venir, et un entrepôt", async () => {
    const [bellecour, lyon] = [await shop(), await warehouse()];
    const [mug] = await mugs();
    const typo = await record(bellecour.id, { [mug]: 1, "MUG-FAUTE": 1 }).expect(400);
    expect(messageOf(typo)).toContain("« MUG-FAUTE »");
    await record(bellecour.id, { [mug]: 1 }, { soldOn: addDays(TODAY, 1) }).expect(400);
    await record(lyon.id, { [mug]: 1 }).expect(409);
    expect(await ctx.prisma.folieShopStockShopSales.count()).toBe(0);
    expect(await discrepancies()).toEqual([]);
  });
});

describe("Folie Shop — le stock face au catalogue", () => {
  it("montre ce qui reste d'un produit archivé et ce qui n'a pas de stock ; les deux faits partent à la boîte d'envoi", async () => {
    const lyon = await warehouse();
    const categoryId = await category("mugs");
    const room = await wardrobe(["S", "M"], ["Vert"]);
    const picks = { sizes: ["S", "M"], colours: ["Vert"], priceCents: 2500 };
    const kept = await onlineTee(categoryId, "tee-garde", room, picks);
    const gone = await onlineMug(categoryId, "mug-fini", 1000);
    const [worn, keptVariant, goneVariant] = [...kept.variants, gone.variants[0]];
    await stock(lyon, goneVariant?.sku ?? "", 4);
    await stock(lyon, worn?.sku ?? "", 1);
    const variantPath = `${PRODUCTS}/${kept.id}/variants/${keptVariant?.id ?? ""}`;
    await admin().post(`${variantPath}/discontinue`).expect(204);
    await admin().post(`${variantPath}/reactivate`).expect(204);
    await admin().post(`${PRODUCTS}/${gone.id}/unpublish`).expect(204);
    await admin().post(`${PRODUCTS}/${gone.id}/archive`).expect(204);

    const archived = await admin().get(`${STOCK}/catalogue/archived-products`).expect(200);
    expect(jsonBody<readonly object[]>(archived)).toEqual([
      {
        sku: goneVariant?.sku,
        productId: gone.id,
        productName: { fr: "Mug mug-fini" },
        pieces: 4,
      },
    ]);
    const without = await admin().get(`${STOCK}/catalogue/without-stock`).expect(200);
    expect(jsonBody<readonly object[]>(without)).toMatchObject([{ sku: keptVariant?.sku }]);

    await ctx.drain();
    const facts = await ctx.prisma.outboxMessage.findMany({
      where: { type: { in: ["folie_shop_variant.reactivated", "folie_shop_product.archived"] } },
      include: { deliveries: true },
      orderBy: { type: "asc" },
    });
    expect(facts.map((fact) => [fact.type, fact.deliveries.length])).toEqual([
      ["folie_shop_product.archived", 0],
      ["folie_shop_variant.reactivated", 0],
    ]);
  });
});
