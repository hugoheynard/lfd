/**
 * E2E de l'**inventaire tournant**, du **comptage sans réseau** et de la
 * lecture d'un code ou d'une étiquette (`documentation/folie-shop/plan-stock.md`,
 * § 6, § 10.4).
 *
 * Ce que ces e2e éprouvent et qu'aucun test unitaire ne peut prouver : une
 * pièce partie dans un carton ou au registre depuis une lecture ancienne met
 * la ligne à recompter, sans qu'aucun écart ne s'invente ; un doute se lève
 * dans la transaction de l'inventaire ; deux personnes n'ouvrent pas la même
 * liste.
 */
import { addDays, instantToLocal } from "@lfd/contracts";

import { MediaStore } from "../src/platform/storage/media-store.js";
import { ADMIN_VERIFIER_OVERRIDE } from "./delivery-rounds-scene.js";
import { bootstrapE2e, jsonBody, type E2eContext } from "./e2e-harness.js";
import { PRODUCTS, shelfScene } from "./folie-shop-shelf-scene.js";
import {
  COUNTS,
  messageOf,
  statuses,
  STOCK,
  stockScene,
  TRANSFERS,
  type Place,
} from "./folie-shop-stock-scene.js";
import { InMemoryMediaStore } from "./in-memory-media-store.js";
import { freshIntent, INTENT_KEY } from "./intent-key.js";

const CYCLE = `${STOCK}/cycle-counts`;
const HIGH_THRESHOLD_CENTS = 1_000_000;
const TODAY = instantToLocal(new Date()).day;
const HOUR_SECONDS = 3_600;

interface CycleList {
  readonly dueCount: number;
  readonly lines: readonly {
    readonly sku: string;
    readonly itemClass: string;
    readonly pieces: number;
    readonly lastCountedOn: string | null;
    readonly doubt: { readonly binCode: string } | null;
  }[];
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

const { category, onlineMug } = shelfScene(() => ctx);
const scene = stockScene(() => ctx);
const { admin, warehouse, shop, transit, stock, prepared, ship, created, addBin } = scene;
const { openCount, counted, finish, readCount, threshold, otherAdmin, held } = scene;
const { expectBooksBalanced } = scene;

const list = async (place: Place, query = ""): Promise<CycleList> =>
  jsonBody<CycleList>(await admin().get(`${CYCLE}/warehouses/${place.id}${query}`).expect(200));
const skusOf = async (place: Place) => (await list(place)).lines.map((line) => line.sku);
const doubt = (place: Place, sku: string, binId = place.bin) =>
  admin().post(`${STOCK}/doubts`).send({ locationId: place.id, binId, sku });
const openCycle = (place: Place, skus: readonly string[], agent = admin()) =>
  agent.post(`${CYCLE}/open`).set(INTENT_KEY, freshIntent()).send({ warehouseId: place.id, skus });

describe("Folie Shop — l'inventaire tournant", () => {
  it("les douteux, puis les jamais comptés ; compté partout et validé, l'article sort de la liste", async () => {
    const lyon = await warehouse();
    const aisle = await addBin(lyon.id, "A-1");
    await threshold(HIGH_THRESHOLD_CENTS);
    for (const sku of ["CAP", "MUG", "TEE"]) {
      await stock(lyon, sku, 5);
    }
    await doubt(lyon, "TEE", aisle).expect(204);
    await doubt(lyon, "TEE", aisle).expect(204);
    expect(await list(lyon)).toMatchObject({
      dueCount: 3,
      lines: [
        { sku: "TEE", itemClass: "C", pieces: 5, doubt: { binCode: "A-1" } },
        { sku: "CAP", lastCountedOn: null, doubt: null },
        { sku: "MUG" },
      ],
    });
    expect((await list(lyon, "?limit=1")).lines).toHaveLength(1);

    const opened = await openCycle(lyon, ["TEE", "CAP"]).expect(201);
    const { id } = jsonBody<{ id: string }>(opened);
    expect(await skusOf(lyon)).toEqual(["MUG"]);
    await counted(id, lyon.bin, "TEE", 4).expect(204);
    await counted(id, lyon.bin, "CAP", 5).expect(204);
    await finish(id).expect(204);
    expect(await skusOf(lyon)).toEqual(["MUG"]);
    const rows = await ctx.prisma.folieShopStockLastCount.findMany({ orderBy: { itemRef: "asc" } });
    expect(rows.map((row) => [row.itemRef, row.countId])).toEqual([
      ["CAP", id],
      ["TEE", id],
    ]);
    expect(await ctx.prisma.folieShopStockDoubt.findMany()).toMatchObject([
      { itemRef: "TEE", settledByCountId: id },
    ]);
    await doubt(lyon, "CAP").expect(204);
    expect((await list(lyon)).lines[0]).toMatchObject({ sku: "CAP", lastCountedOn: TODAY });
    await expectBooksBalanced();
  });

  it("compter une seule étagère ne compte pas l'article", async () => {
    const lyon = await warehouse();
    await addBin(lyon.id, "A-1");
    await threshold(HIGH_THRESHOLD_CENTS);
    await stock(lyon, "TEE", 5);
    const id = await openCount(lyon.id, { kind: "bins", binIds: [lyon.bin] });
    await counted(id, lyon.bin, "TEE", 5).expect(204);
    await finish(id).expect(204);
    expect(await skusOf(lyon)).toEqual(["TEE"]);
  });

  it("la fréquence échue ramène l'article, selon sa classe", async () => {
    const [lyon, bellecour] = [await warehouse(), await shop()];
    await threshold(HIGH_THRESHOLD_CENTS);
    const mug = (await onlineMug(await category("mugs"), "mug", 1000)).variants[0]?.sku ?? "";
    await stock(bellecour, mug, 5, 500_000n);
    await created(`${STOCK}/shop-sales`, {
      ...{ locationId: bellecour.id, soldOn: TODAY, lines: [{ sku: mug, quantity: 5 }] },
    });
    await stock(lyon, mug, 5);
    await stock(lyon, "TEE", 5);
    const id = await openCount(lyon.id);
    await counted(id, lyon.bin, mug, 5).expect(204);
    await counted(id, lyon.bin, "TEE", 5).expect(204);
    await finish(id).expect(204);
    expect(await skusOf(lyon)).toEqual([]);
    const twoMonthsAgo = new Date(`${addDays(TODAY, -62)}T12:00:00.000Z`);
    await ctx.prisma.folieShopStockLastCount.updateMany({ data: { countedAt: twoMonthsAgo } });
    expect((await list(lyon)).lines).toMatchObject([{ sku: mug, itemClass: "A" }]);

    await admin().put(`${CYCLE}/cadence`).send({ aMonths: 3, bMonths: 3, cMonths: 3 }).expect(204);
    expect(await skusOf(lyon)).toEqual([]);
    expect(
      messageOf(
        await admin()
          .put(`${CYCLE}/cadence`)
          .send({ aMonths: 4, bMonths: 3, cMonths: 3 })
          .expect(400),
      ),
    ).toContain("au moins aussi souvent");
    const cadence = await admin().get(`${CYCLE}/cadence`).expect(200);
    expect(jsonBody<object>(cadence)).toEqual({ aMonths: 3, bMonths: 3, cMonths: 3 });
  });

  it("deux personnes ouvrent la même liste ensemble : un seul inventaire", async () => {
    const lyon = await warehouse();
    await stock(lyon, "TEE", 5);
    const agents = [admin(), await otherAdmin("compteuse")];
    const responses = await Promise.all(agents.map((agent) => openCycle(lyon, ["TEE"], agent)));
    expect(statuses(responses)).toEqual([201, 409]);
    expect(await ctx.prisma.folieShopStockCount.count()).toBe(1);
  });

  it("des étagères vides signalées ensemble ne font qu'un doute ; une boutique n'en a pas", async () => {
    const [lyon, bellecour] = [await warehouse(), await shop()];
    await stock(lyon, "TEE", 5);
    const responses = await Promise.all([1, 2, 3].map(() => doubt(lyon, "TEE")));
    expect(statuses(responses)).toEqual([204, 204, 204]);
    expect(await ctx.prisma.folieShopStockDoubt.count()).toBe(1);
    expect(messageOf(await doubt(bellecour, "TEE").expect(400))).toContain("TEE");
    await stock(bellecour, "TEE", 1);
    expect(messageOf(await doubt(bellecour, "TEE").expect(409))).toContain("Boutique Bellecour");
    await admin().get(`${CYCLE}/warehouses/${bellecour.id}`).expect(409);
  });
});

describe("Folie Shop — compter sans réseau", () => {
  const manual = (id: string, place: Place, pieces: number, ageSeconds?: number) =>
    admin()
      .post(`${COUNTS}/${id}/counted`)
      .send({
        ...{ entryId: freshIntent(), binId: place.bin, sku: "TEE", counted: pieces },
        ...(ageSeconds === undefined ? {} : { ageSeconds }),
      });
  /** Un entrepôt de dix pièces, dont l'entrée date d'hier : elle précède toute lecture. */
  const settledWarehouse = async (): Promise<Place> => {
    const lyon = await warehouse();
    await threshold(HIGH_THRESHOLD_CENTS);
    await stock(lyon, "TEE", 10);
    await ctx.prisma.$executeRawUnsafe(
      `ALTER TABLE "folie_shop"."stock_movement" DISABLE TRIGGER USER`,
    );
    await ctx.prisma.folieShopStockMovement.updateMany({
      data: { occurredAt: new Date(Date.now() - 24 * HOUR_SECONDS * 1_000) },
    });
    await ctx.prisma.$executeRawUnsafe(
      `ALTER TABLE "folie_shop"."stock_movement" ENABLE TRIGGER USER`,
    );
    return lyon;
  };

  it("un départ depuis la lecture : la ligne se recompte et dit pourquoi, aucun écart ne s'écrit", async () => {
    const [lyon, bellecour] = [await settledWarehouse(), await shop()];
    await transit();
    const id = await openCount(lyon.id);
    await ship(await prepared(lyon, bellecour, { TEE: 4 }, true));
    await manual(id, lyon, 10, HOUR_SECONDS).expect(204);
    expect((await readCount(id)).lines).toMatchObject([
      { counted: 10, toRecount: true, recountReason: "moved_since_reading" },
    ]);
    expect(messageOf(await finish(id).expect(409))).toContain("TEE (GENERAL)");
    await manual(id, lyon, 6).expect(204);
    expect((await readCount(id)).lines).toMatchObject([
      { counted: 6, gap: 0, toRecount: false, recountReason: null },
    ]);
    await finish(id).expect(204);
    expect((await held(lyon.id, "TEE")).onHand).toBe(6);
    await expectBooksBalanced();
  });

  it("un carton rempli ou rendu depuis la lecture, que le registre ne voit pas", async () => {
    const [lyon, bellecour] = [await settledWarehouse(), await shop()];
    const id = await openCount(lyon.id);
    await manual(id, lyon, 10, HOUR_SECONDS).expect(204);
    expect((await readCount(id)).lines).toMatchObject([{ gap: 0, toRecount: false }]);
    const transfer = await prepared(lyon, bellecour, { TEE: 4 }, true);
    await manual(id, lyon, 10, HOUR_SECONDS).expect(204);
    expect((await readCount(id)).lines).toMatchObject([{ toRecount: true }]);
    const before = await ctx.prisma.folieShopStockPickChange.count();
    await admin().post(`${TRANSFERS}/${transfer}/reopen`).expect(204);
    expect(await ctx.prisma.folieShopStockPickChange.count()).toBe(before + 1);
  });

  it("une allocation ne vide pas l'étagère : la lecture ancienne tient", async () => {
    const lyon = await settledWarehouse();
    const web = await scene.online(lyon);
    const id = await openCount(lyon.id);
    await created(`${STOCK}/allocations`, {
      ...{ onlineLocationId: web.id, direction: "allocate" },
      lines: [{ binId: lyon.bin, sku: "TEE", quantity: 3 }],
    });
    await manual(id, lyon, 10, HOUR_SECONDS).expect(204);
    expect((await readCount(id)).lines).toMatchObject([{ gap: 0, toRecount: false }]);
  });

  it("au scan, l'ancienneté s'écrit avec la lecture ; hors bornes, elle est refusée", async () => {
    const lyon = await settledWarehouse();
    const id = await openCount(lyon.id);
    const scan = (scanId: string, ageSeconds: number) =>
      admin()
        .post(`${COUNTS}/${id}/scans`)
        .send({ scans: [{ scanId, binId: lyon.bin, code: "INCONNU", ageSeconds }] });
    await scan("a", 90).expect(204);
    const entries = await ctx.prisma.folieShopStockCountEntry.findMany();
    expect(entries).toMatchObject([{ entryId: "a", ageSeconds: 90 }]);
    for (const age of [-1, 0.5, 604_801]) {
      await manual(id, lyon, 10, age).expect(400);
    }
  });
});

describe("Folie Shop — du code à l'article", () => {
  it("un SKU et un inconnu, dans l'ordre demandé", async () => {
    const mug = (await onlineMug(await category("mugs"), "mug", 1000)).variants[0]?.sku ?? "";
    const found = await admin()
      .get(`${STOCK}/articles/by-code`)
      .query({ code: ["INCONNU", mug] })
      .expect(200);
    expect(jsonBody<object>(found)).toMatchObject([
      { code: "INCONNU", known: false, sku: null, article: null },
      { code: mug, known: true, sku: mug, article: { productName: { fr: "Mug mug" } } },
    ]);
    await admin().get(`${STOCK}/articles/by-code`).expect(400);
  });
});

describe("Folie Shop — l'étiquette d'un article", () => {
  it("son nom, son code-barres et son prix TTC ; un SKU inconnu est dit inconnu", async () => {
    const product = await onlineMug(await category("mugs"), "mug", 1250);
    const { id = "", sku = "" } = product.variants[0] ?? {};
    const labels = (skus: readonly string[]) =>
      admin().get(`${STOCK}/articles/labels`).query({ sku: skus });
    await admin()
      .patch(`${PRODUCTS}/${product.id}/variants/${id}/barcode`)
      .send({ gtin: "4006381333931" })
      .expect(204);
    expect(jsonBody<object>(await labels(["INCONNU", sku]).expect(200))).toEqual([
      { sku: "INCONNU", article: null, gtin: null, priceCents: null },
      {
        sku,
        article: {
          productId: product.id,
          productName: { fr: "Mug mug" },
          sizeCode: null,
          colourName: null,
        },
        gtin: "4006381333931",
        priceCents: 1250,
      },
    ]);
    await labels([]).expect(400);
    await labels(Array.from({ length: 201 }, (_, rank) => `FS-${String(rank)}`)).expect(400);
  });
});
