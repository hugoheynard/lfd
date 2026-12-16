/**
 * E2E d'une **liste de colisage sur un conteneur qui porte une commande
 * soldée** (`documentation/folie-shop/plan-stock.md`, § 4.4 bis).
 *
 * Ce qu'aucun test unitaire ne peut prouver : la base rend les pièces d'une
 * commande soldée déjà dans ce conteneur, et d'aucun autre ; l'import les garde
 * ou les réduit sans jamais en ajouter ; il ne retire pas une ligne que la
 * personne n'a pas vue partir.
 */
import { bootstrapE2e, jsonBody, type E2eContext } from "./e2e-harness.js";
import { MediaStore } from "../src/platform/storage/media-store.js";
import { ADMIN_VERIFIER_OVERRIDE } from "./delivery-rounds-scene.js";
import { purchasingScene, PURCHASING } from "./folie-shop-purchasing-scene.js";
import { messageOf, stockScene } from "./folie-shop-stock-scene.js";
import { InMemoryMediaStore } from "./in-memory-media-store.js";
import { freshIntent, INTENT_KEY } from "./intent-key.js";

const COLUMNS = { carton: "CTN", pieces: "QTY", code: "SKU" };

interface Preview {
  readonly confirmable: boolean;
  readonly rows: readonly {
    readonly problem: string | null;
    readonly message: string | null;
    readonly orders: readonly { readonly reference: string; readonly pieces: number }[];
  }[];
  readonly reductions: readonly {
    readonly orderItemId: string;
    readonly orderClosed: boolean;
    readonly before: number;
    readonly after: number;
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

const { admin, created, warehouse } = stockScene(() => ctx);
const { supplier, skus, placedOrder } = purchasingScene(() => ctx);

/** Un conteneur avec dix pièces d'une commande en cours et cinq d'une commande soldée depuis. */
async function scene() {
  const [supplierId, lyon] = [await supplier(), await warehouse()];
  const [open = "", closed = ""] = await skus(2);
  const running = await placedOrder(supplierId, lyon.id, {
    ...{ sku: open, pieces: 20, unitPriceMinor: 450 },
  });
  const done = await placedOrder(supplierId, lyon.id, {
    ...{ sku: closed, pieces: 12, unitPriceMinor: 900 },
  });
  const shipmentId = await created(`${PURCHASING}/shipments`, {
    ...{ reference: "MSKU-1", carrier: null },
    ...{ destinationLocationId: lyon.id, expectedArrivalOn: null },
  });
  const path = `${PURCHASING}/shipments/${shipmentId}`;
  await admin().put(`${path}/lines/${running.itemId}`).send({ pieces: 10 }).expect(204);
  await admin().put(`${path}/lines/${done.itemId}`).send({ pieces: 5 }).expect(204);
  await admin().post(`${PURCHASING}/orders/${done.orderId}/close`).expect(204);

  const send = (url: string, pieces: readonly (readonly [string, number])[], more: object) =>
    admin()
      .post(url)
      .set(INTENT_KEY, freshIntent())
      .attach(
        "file",
        Buffer.from(
          ["CTN,SKU,QTY", ...pieces.map(([sku, count]) => `C1,${sku},${String(count)}`)].join("\n"),
        ),
        "ningbo.csv",
      )
      .field("request", JSON.stringify({ supplierId, columns: COLUMNS, ...more }));
  const lists = `${path}/packing-lists`;
  return {
    ...{ open, closed, running, done, lists },
    preview: async (...pieces: readonly (readonly [string, number])[]) =>
      jsonBody<Preview>(await send(`${lists}/preview`, pieces, {}).expect(200)),
    load: (pieces: readonly (readonly [string, number])[], more: object = {}) =>
      send(lists, pieces, more),
    carried: async () => {
      const { lines } = jsonBody<{
        lines: readonly { readonly orderItemId: string; readonly pieces: number }[];
      }>(await admin().get(path).expect(200));
      return Object.fromEntries(lines.map(({ orderItemId, pieces }) => [orderItemId, pieces]));
    },
  };
}

describe("Folie Shop — une liste de colisage et une commande soldée", () => {
  /** Régression : l'import effaçait les lignes de la commande soldée sans pouvoir les remettre. */
  it("reconnaît ses pièces déjà dans le conteneur, les confirme ou les réduit, n'en ajoute pas", async () => {
    const { open, closed, running, done, preview, load, carried } = await scene();
    const both = await preview([open, 12], [closed, 5]);
    expect(both).toMatchObject({ confirmable: true, reductions: [] });
    expect(both.rows[1]?.orders).toMatchObject([{ pieces: 5 }]);
    await load([
      [open, 12],
      [closed, 5],
    ]).expect(201);
    expect(await carried()).toEqual({ [running.itemId]: 12, [done.itemId]: 5 });

    const more = await preview([open, 12], [closed, 6]);
    expect(more).toMatchObject({ confirmable: false, rows: [{}, { problem: "exceeds_order" }] });
    expect(more.rows[1]?.message).toContain("soldée");
    await load([[closed, 6]]).expect(409);

    expect((await preview([open, 12], [closed, 3])).reductions).toMatchObject([
      { orderItemId: done.itemId, orderClosed: true, before: 5, after: 3 },
    ]);
    await load([
      [open, 12],
      [closed, 3],
    ]).expect(201);
    expect(await carried()).toEqual({ [running.itemId]: 12, [done.itemId]: 3 });
    // Réduite, elle ne remonte plus : la commande est soldée.
    expect((await preview([open, 12], [closed, 4])).confirmable).toBe(false);
  });

  it("ne retire une ligne soldée que si la personne l'a vue partir dans l'aperçu", async () => {
    const { open, running, done, preview, load, carried } = await scene();
    expect((await preview([open, 10])).reductions).toMatchObject([
      { orderItemId: done.itemId, orderClosed: true, before: 5, after: 0 },
    ]);
    const refused = messageOf(await load([[open, 10]]).expect(409));
    expect(refused).toContain("soldée");
    await load([[open, 10]], { seenRemovals: [] }).expect(409);
    expect(await carried()).toEqual({ [running.itemId]: 10, [done.itemId]: 5 });
    expect(await ctx.prisma.folieShopPackingList.count()).toBe(0);
    await load([[open, 10]], { seenRemovals: [done.itemId] }).expect(201);
    expect(await carried()).toEqual({ [running.itemId]: 10 });
  });

  it("une ligne en cours ajoutée après l'aperçu n'est pas retirée à l'insu de la personne", async () => {
    const { closed, running, done, load, carried } = await scene();
    const refused = messageOf(await load([[closed, 5]], { seenRemovals: [] }).expect(409));
    expect(refused).toContain("Relancez l'aperçu");
    expect(await carried()).toEqual({ [running.itemId]: 10, [done.itemId]: 5 });
  });

  it("les pièces d'une commande soldée portées par un AUTRE conteneur ne sont pas reconnues", async () => {
    const { closed, lists, done } = await scene();
    const other = await created(`${PURCHASING}/shipments`, {
      ...{ reference: "MSKU-2", carrier: null, expectedArrivalOn: null },
      destinationLocationId: (
        await ctx.prisma.folieShopStockLocation.findFirstOrThrow({ where: { kind: "warehouse" } })
      ).id,
    });
    expect(lists).not.toContain(other);
    const { supplierId } = await ctx.prisma.folieShopPurchaseOrder.findUniqueOrThrow({
      where: { id: done.orderId },
      select: { supplierId: true },
    });
    const read = await admin()
      .post(`${PURCHASING}/shipments/${other}/packing-lists/preview`)
      .attach("file", Buffer.from(`CTN,SKU,QTY\nC1,${closed},1\n`), "ningbo.csv")
      .field("request", JSON.stringify({ supplierId, columns: COLUMNS }))
      .expect(200);
    expect(jsonBody<Preview>(read).rows).toMatchObject([{ problem: "article_unknown" }]);
  });
});
