/**
 * E2E des **verrous** de la Folie Shop : l'archivage d'un emplacement contre ce
 * qui y entre (`documentation/folie-shop/plan-stock.md`, § 5.1–5.3), et l'ordre
 * que tous les gestes des achats suivent (§ 4.3, § 10.3 bis).
 *
 * Un croisement se joue ici à coup sûr, pas au hasard d'une course : une
 * transaction ouverte par le test tient le verrou d'un geste concurrent, le
 * geste éprouvé part pendant ce temps, et on regarde ce qu'il attend.
 */
import { addDays, instantToLocal } from "@lfd/contracts";

import { MediaStore } from "../src/platform/storage/media-store.js";
import { ADMIN_VERIFIER_OVERRIDE } from "./delivery-rounds-scene.js";
import { bootstrapE2e, type E2eContext } from "./e2e-harness.js";
import { RACE_ROUNDS } from "./folie-shop-online-scene.js";
import { purchasingScene, PURCHASING } from "./folie-shop-purchasing-scene.js";
import {
  LOCATIONS,
  messageOf,
  STOCK,
  stockScene,
  TRANSFERS,
  type Place,
} from "./folie-shop-stock-scene.js";
import { InMemoryMediaStore } from "./in-memory-media-store.js";
import { freshIntent, INTENT_KEY } from "./intent-key.js";

const TODAY = instantToLocal(new Date()).day;
/** Le temps qu'un geste lancé atteigne le verrou qu'il attend. */
const REACHES_LOCK_MS = 400;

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
const { admin, created, warehouse, shop, online, stock, held, expectBooksBalanced } = scene;
const { supplier, skus, placedOrder } = purchasingScene(() => ctx);

type Transaction = Parameters<Parameters<E2eContext["prisma"]["$transaction"]>[0]>[0];

/**
 * Tient une transaction pendant qu'un geste part, joue `meanwhile` quand le
 * geste a atteint son verrou, puis valide ; rend ce que le geste a donné.
 */
async function against<T>(
  hold: (tx: Transaction) => Promise<unknown>,
  gesture: () => Promise<T>,
  meanwhile: (tx: Transaction) => Promise<unknown> = () => Promise.resolve(),
): Promise<PromiseSettledResult<T>> {
  const started = await ctx.prisma.$transaction(async (tx) => {
    await hold(tx);
    const outcome = Promise.allSettled([gesture()]);
    await new Promise((resolve) => {
      setTimeout(resolve, REACHES_LOCK_MS);
    });
    await meanwhile(tx);
    return { outcome };
  });
  return (await started.outcome)[0];
}

/** Un archivage en cours : le verrou de l'emplacement, son état écrit, pas encore validé. */
const archiving = (locationId: string) => async (tx: Transaction) => {
  await tx.$queryRaw`
    SELECT "id" FROM "folie_shop"."stock_location" WHERE "id" = ${locationId} FOR NO KEY UPDATE`;
  await tx.folieShopStockLocation.update({
    where: { id: locationId },
    data: { status: "archived" },
  });
};

const refusalOf = (outcome: PromiseSettledResult<unknown>): string =>
  outcome.status === "rejected" ? String(outcome.reason) : "";

/** Un transfert en brouillon d'une pièce. */
const drafted = (from: Place, to: Place, sku: string) =>
  created(TRANSFERS, {
    ...{ originLocationId: from.id, destinationLocationId: to.id },
    ...{ expectedArrivalOn: addDays(TODAY, 7), lines: [{ sku, quantity: 1 }] },
  });

describe("Folie Shop — archiver un emplacement pendant qu'on y pose des pièces", () => {
  /** Régression : l'écriture lisait l'emplacement sans verrou, et posait ses pièces dans un emplacement archivé. */
  it("une entrée de stock attend l'archivage, puis se refuse", async () => {
    const lyon = await warehouse();
    const outcome = await against(archiving(lyon.id), () => stock(lyon, "SKU-TARD", 3));
    expect(refusalOf(outcome)).toContain("archivé");
    expect(await held(lyon.id, "SKU-TARD")).toEqual({ onHand: 0, reserved: 0 });
  });

  it.each([
    ["à l'entrepôt", (lyon: Place) => Promise.resolve(lyon)],
    ["à l'en-ligne, rangé chez son entrepôt", (lyon: Place) => online(lyon)],
  ])("une entrée %s attend l'archivage de l'adresse, puis se refuse", async (_at, placeIn) => {
    const lyon = await warehouse();
    const bin = await scene.addBin(lyon.id, "A-01");
    const { id } = await placeIn(lyon);
    const outcome = await against(
      async (tx) => {
        await tx.$queryRaw`
          SELECT "id" FROM "folie_shop"."stock_location" WHERE "id" = ${lyon.id}
          FOR NO KEY UPDATE`;
        await tx.folieShopStockBin.update({ where: { id: bin }, data: { status: "archived" } });
      },
      () => stock({ id, bin }, "SKU-TARD", 3),
    );
    expect(refusalOf(outcome)).toContain("StockBinNotFoundError");
    expect(await held(id, "SKU-TARD")).toEqual({ onHand: 0, reserved: 0 });
  });

  it("préparer un transfert attend l'archivage de sa destination, puis se refuse", async () => {
    const [lyon, bellecour] = [await warehouse(), await shop()];
    const [sku = ""] = await skus(1);
    await stock(lyon, sku, 3);
    const id = await drafted(lyon, bellecour, sku);
    const outcome = await against(archiving(bellecour.id), () =>
      admin().post(`${TRANSFERS}/${id}/prepare`).expect(409),
    );
    expect((await held(lyon.id, sku)).reserved).toBe(0);
    expect(outcome.status === "fulfilled" ? messageOf(outcome.value) : "").toContain("archivé");
  });

  it("ouvrir un contingent attend l'archivage de l'en-ligne, puis se refuse", async () => {
    const lyon = await warehouse();
    const web = await online(lyon);
    const [sku = ""] = await skus(1);
    const item = { sku, pieces: 5, unitPriceMinor: 700 };
    await placedOrder(await supplier("Atelier Porto", "EUR"), lyon.id, item);
    const outcome = await against(archiving(web.id), () =>
      admin().put(`${STOCK}/preorder-quotas/${web.id}/${sku}`).send({ cap: 2 }).expect(409),
    );
    expect(outcome.status).toBe("fulfilled");
    expect(await ctx.prisma.folieShopStockPreorderQuota.count()).toBe(0);
  });

  it("deux écritures au même emplacement ne s'attendent pas", async () => {
    const lyon = await warehouse();
    let written = false;
    await against(
      (tx) => tx.$queryRaw`
        SELECT "id" FROM "folie_shop"."stock_location" WHERE "id" = ${lyon.id} FOR SHARE`,
      async () => {
        await stock(lyon, "SKU-B", 3);
        written = true;
      },
      () => {
        expect(written).toBe(true);
        return Promise.resolve();
      },
    );
  });

  it("lancés ensemble par leurs vraies portes : jamais de pièces dans un emplacement archivé", async () => {
    for (let round = 0; round < RACE_ROUNDS; round += 1) {
      const name = `Boutique ${String(round)}`;
      const place = await shop(name);
      const [entry, archive] = await Promise.allSettled([
        stock(place, "SKU-C", 2),
        admin().post(`${LOCATIONS}/${place.id}/archive`),
      ]);
      const { onHand } = await held(place.id, "SKU-C");
      const { status } = await ctx.prisma.folieShopStockLocation.findUniqueOrThrow({
        where: { id: place.id },
      });
      expect([entry.status, archive.status === "fulfilled" ? archive.value.status : 0]).toEqual(
        status === "archived" ? ["rejected", 204] : ["fulfilled", 409],
      );
      expect(onHand).toBe(status === "archived" ? 0 : 2);
    }
    await expectBooksBalanced();
  });
});

describe("Folie Shop — l'ordre des verrous des achats", () => {
  const season = (code: string) =>
    created(`${PURCHASING}/seasons`, {
      ...{ code, buyingFrom: addDays(TODAY, -30), buyingTo: addDays(TODAY, 60) },
      ...{ salesFrom: addDays(TODAY, 30), salesTo: addDays(TODAY, 180) },
    });
  const draft = (supplierId: string, warehouseId: string, seasonId: string) =>
    created(`${PURCHASING}/orders`, {
      ...{ supplierId, destinationLocationId: warehouseId, estimatedArrivalOn: null },
      ...{ supplierReference: null, seasonId },
    });

  const holdSeason = (id: string) => (tx: Transaction) =>
    tx.$queryRaw`SELECT "id" FROM "folie_shop"."season" WHERE "id" = ${id} FOR UPDATE`;
  const takeSeason = (id: string) => (tx: Transaction) =>
    tx.$queryRaw`SELECT "id" FROM "folie_shop"."season" WHERE "id" = ${id} FOR UPDATE NOWAIT`;
  /** Refusé aussitôt si le geste en attente tient déjà le fournisseur : l'interblocage. */
  const takeSupplier = (id: string) => (tx: Transaction) =>
    tx.$queryRaw`SELECT "id" FROM "folie_shop"."supplier" WHERE "id" = ${id} FOR UPDATE NOWAIT`;

  /** Régression : la proposition prenait le fournisseur avant la saison, à l'envers d'un brouillon. */
  it("une proposition attend la saison sans tenir le fournisseur", async () => {
    const [supplierId, lyon, seasonId] = [
      await supplier(),
      await warehouse(),
      await season("PE27"),
    ];
    const [sku = ""] = await skus(1);
    const outcome = await against(
      holdSeason(seasonId),
      () =>
        admin()
          .post(`${PURCHASING}/proposals/draft`)
          .set(INTENT_KEY, freshIntent())
          .send({ seasonId, supplierId, warehouseId: lyon.id, skus: [sku] }),
      takeSupplier(supplierId),
    );
    // Rien à acheter : la proposition est allée au bout de son calcul.
    expect(outcome.status === "fulfilled" ? outcome.value.status : 0).toBe(409);
  });

  it("un brouillon et une commande qui passe attendent la saison sans tenir le fournisseur", async () => {
    const [supplierId, lyon, seasonId] = [
      await supplier(),
      await warehouse(),
      await season("PE27"),
    ];
    const [sku = ""] = await skus(1);
    const orderId = await draft(supplierId, lyon.id, seasonId);
    const path = `${PURCHASING}/orders/${orderId}`;
    const lineId = await created(`${path}/lines/pieces`, { sku, pieces: 1 });
    await admin()
      .put(`${PURCHASING}/order-prices/${orderId}/lines/${lineId}`)
      .send({ unitPriceMinor: 450 })
      .expect(204);
    for (const gesture of [
      () => draft(supplierId, lyon.id, seasonId),
      async () => {
        await admin().post(`${path}/place`).expect(204);
        return orderId;
      },
    ]) {
      const outcome = await against(holdSeason(seasonId), gesture, takeSupplier(supplierId));
      expect(outcome.status).toBe("fulfilled");
    }
  });

  /** Régression : deux commandes qui échangeaient leurs saisons les prenaient chacune à l'envers de l'autre. */
  it("changer une commande de saison les prend par identifiant, dans les deux sens", async () => {
    const [supplierId, lyon] = [await supplier(), await warehouse()];
    const [low = "", high = ""] = [await season("PE27"), await season("AH27")].sort();
    for (const [from, to] of [
      [low, high],
      [high, low],
    ] as const) {
      const orderId = await draft(supplierId, lyon.id, from);
      const outcome = await against(
        holdSeason(low),
        () =>
          admin().put(`${PURCHASING}/orders/${orderId}/season`).send({ seasonId: to }).expect(204),
        takeSeason(high),
      );
      expect(outcome.status).toBe("fulfilled");
    }
  });

  it("deux commandes échangent leurs saisons ensemble sans s'interbloquer", async () => {
    const [supplierId, lyon] = [await supplier(), await warehouse()];
    const seasons = [await season("PE27"), await season("AH27")] as const;
    const orders = [
      await draft(supplierId, lyon.id, seasons[0]),
      await draft(supplierId, lyon.id, seasons[1]),
    ] as const;
    for (let round = 0; round < RACE_ROUNDS; round += 1) {
      const turn = round % 2;
      const move = (orderId: string, seasonId: string | undefined) =>
        admin().put(`${PURCHASING}/orders/${orderId}/season`).send({ seasonId });
      const both = await Promise.all([
        move(orders[0], seasons[1 - turn]),
        move(orders[1], seasons[turn]),
      ]);
      expect(both.map(({ status }) => status)).toEqual([204, 204]);
    }
  });
});
