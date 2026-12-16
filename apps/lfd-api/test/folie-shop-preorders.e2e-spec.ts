/**
 * E2E des **précommandes** de la Folie Shop — le contingent, la pose, le service
 * à la réception, et le signal quand les achats réduisent ce qui arrive
 * (`documentation/folie-shop/plan-stock.md`, § 7.2, lot S9).
 *
 * Ce qu'aucun test unitaire ne peut prouver : deux précommandes sur la dernière
 * place n'en laissent qu'une ; une précommande qui croise la réception est
 * servie, ou attend, jamais les deux ni aucune ; les pièces reçues sont
 * affectées dans la transaction qui les fait entrer ; un fait des achats passe
 * par la boîte d'envoi et fait sonner la cloche.
 */
import { addDays, instantToLocal } from "@lfd/contracts";

import { PreorderDesk } from "../src/folie-shop/stock/channels/index.js";
import type { Instant } from "../src/platform/context/request-context.js";
import { MediaStore } from "../src/platform/storage/media-store.js";
import { Clock } from "../src/platform/time/clock.js";
import { SystemClock } from "../src/platform/time/system-clock.js";
import { ADMIN_VERIFIER_OVERRIDE } from "./delivery-rounds-scene.js";
import { bootstrapE2e, jsonBody, type E2eContext } from "./e2e-harness.js";
import {
  cartExpiry,
  lineRef,
  onlineScene,
  outcomes,
  RACE_ROUNDS,
} from "./folie-shop-online-scene.js";
import { shelfScene } from "./folie-shop-shelf-scene.js";
import { PURCHASING, purchasingScene, type OrderedItem } from "./folie-shop-purchasing-scene.js";
import { LOCATIONS, messageOf, STOCK, stockScene, type Place } from "./folie-shop-stock-scene.js";
import { InMemoryMediaStore } from "./in-memory-media-store.js";
import { INTENT_KEY, freshIntent } from "./intent-key.js";
import { TEST_RECOMPUTE_TOKEN } from "./setup-env.js";

const QUOTAS = `${STOCK}/preorder-quotas`;
const RECEIPTS = `${STOCK}/receipts`;
const TODAY = instantToLocal(new Date()).day;
const HOUR_MS = 3_600_000;
const STAGGER_MS = 8;
/** Le temps qu'un geste lancé atteigne le verrou qu'il attend. */
const REACHES_LOCK_MS = 400;

const after = (delayMs: number): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, delayMs);
  });

class ShiftableClock extends SystemClock {
  shiftMs = 0;

  override now(): Instant {
    return new Date(super.now().getTime() + this.shiftMs);
  }
}

const clock = new ShiftableClock();
let ctx: E2eContext;

beforeAll(async () => {
  ctx = await bootstrapE2e({
    overrides: [
      ADMIN_VERIFIER_OVERRIDE,
      { token: MediaStore, value: new InMemoryMediaStore() },
      { token: Clock, value: clock },
    ],
  });
});

afterAll(async () => {
  await ctx.close();
});

beforeEach(async () => {
  clock.shiftMs = 0;
  await ctx.reset();
});

const { admin, created, warehouse, shop, online, stock, held, expectBooksBalanced } = stockScene(
  () => ctx,
);
const { preordered, reserved, offered, heldBy, movementsOf, notices, announced, release, sell } =
  onlineScene(() => ctx);
const { supplier, skus, placedOrder } = purchasingScene(() => ctx);

interface QuotaView {
  readonly sku: string;
  readonly cap: number;
  readonly reserved: number;
  readonly incoming: number;
  readonly overpromised: boolean;
  readonly waiting: readonly { readonly orderLineRef: string; readonly pieces: number }[];
}

const quotas = async (): Promise<readonly QuotaView[]> =>
  jsonBody<readonly QuotaView[]>(await admin().get(QUOTAS).expect(200));
const setCap = (place: Place, sku: string, cap: number) =>
  admin().put(`${QUOTAS}/${place.id}/${sku}`).send({ cap });
const close = (place: Place, sku: string) => admin().post(`${QUOTAS}/${place.id}/${sku}/close`);

/** Une commande passée vers l'entrepôt d'un en-ligne, en euros : aucune réception n'attend de taux. */
async function incoming(pieces: number) {
  const lyon = await warehouse();
  const web = await online(lyon);
  const [tee = ""] = await skus(1);
  const supplierId = await supplier("Atelier Porto", "EUR");
  const item = await placedOrder(supplierId, lyon.id, { sku: tee, pieces, unitPriceMinor: 700 });
  return { lyon, web, tee, item, supplierId };
}

/** Un conteneur parti et arrivé. */
async function arrived(lyon: Place, item: OrderedItem, pieces: number): Promise<string> {
  const shipmentId = await created(`${PURCHASING}/shipments`, {
    ...{ reference: `MSKU-${lineRef().slice(-6)}`, carrier: null },
    ...{ destinationLocationId: lyon.id, expectedArrivalOn: null },
  });
  const path = `${PURCHASING}/shipments/${shipmentId}`;
  await admin().put(`${path}/lines/${item.itemId}`).send({ pieces }).expect(204);
  await admin().post(`${path}/depart`).send({ departedOn: TODAY }).expect(204);
  await admin().post(`${path}/arrive`).send({ arrivedOn: TODAY }).expect(204);
  return shipmentId;
}

/** Une réception comptée, prête à valider ; son identifiant. */
async function countedReceipt(
  lyon: Place,
  item: OrderedItem,
  announcedPieces: number,
  good: number,
): Promise<string> {
  const receiptId = await created(RECEIPTS, {
    shipmentId: await arrived(lyon, item, announcedPieces),
  });
  await admin()
    .put(`${RECEIPTS}/${receiptId}/counts/${item.sku}`)
    .send({ good, damaged: 0 })
    .expect(204);
  return receiptId;
}

const validate = (receiptId: string) => admin().post(`${RECEIPTS}/${receiptId}/validate`);

describe("Folie Shop — ouvrir une précommande", () => {
  it("dans la limite de ce qui arrive : ouvrir, relever, baisser, fermer", async () => {
    const { web, tee } = await incoming(10);
    expect(messageOf(await setCap(web, tee, 11).expect(409))).toContain("10 sont à venir");
    await setCap(web, tee, 4).expect(204);
    await setCap(web, tee, 10).expect(204);
    const line = await preordered(web, tee, 3);
    expect(await offered(tee)).toEqual({ "En ligne": { available: 0, preorderable: 7 } });
    expect(messageOf(await setCap(web, tee, 2).expect(409))).toContain("déjà précommandés");
    await setCap(web, tee, 5).expect(204);
    await close(web, tee).expect(204);
    await close(web, tee).expect(204);
    expect(await quotas()).toMatchObject([
      {
        ...{ sku: tee, cap: 3, reserved: 3, incoming: 10, overpromised: false },
        waiting: [{ orderLineRef: line, pieces: 3 }],
      },
    ]);
    await expect(preordered(web, tee, 1)).rejects.toThrow("épuisé ou fermé");
    await release(line);
    await close(web, tee).expect(204);
    expect(await quotas()).toEqual([]);
  });

  it("pas ailleurs qu'en ligne, pas pour un kit virtuel, pas sans à venir", async () => {
    const { lyon, web, tee } = await incoming(5);
    const bellecour = await shop();
    expect(messageOf(await setCap(bellecour, tee, 1).expect(409))).toContain(
      "emplacement en ligne",
    );
    expect(messageOf(await setCap(lyon, tee, 1).expect(409))).toContain("emplacement en ligne");
    await setCap(web, "SKU-INCONNU", 1).expect(409);
    await setCap(web, tee, 0).expect(400);
  });

  it("un article ouvert en précommande ne devient pas un kit virtuel, et son en-ligne ne s'archive pas", async () => {
    const { lyon, web, tee, supplierId } = await incoming(5);
    const { category, onlineMug } = shelfScene(() => ctx);
    const boxed = await onlineMug(await category("coffrets"), "coffret", 2_000);
    const kit = boxed.variants[0]?.sku ?? "";
    const item = await placedOrder(supplierId, lyon.id, {
      ...{ sku: kit, pieces: 5, unitPriceMinor: 900 },
    });
    await setCap(web, kit, 5).expect(204);
    // La commande soldée, plus rien n'arrive : seul le contingent retient encore l'article.
    await admin().post(`${PURCHASING}/orders/${item.orderId}/close`).expect(204);
    const refused = await admin()
      .post(`${STOCK}/kit-recipes`)
      .set(INTENT_KEY, freshIntent())
      .send({ kitSku: kit, mode: "virtual", components: [{ sku: tee, quantity: 1 }] })
      .expect(409);
    expect(messageOf(refused)).toContain("une précommande ouverte");
    expect(messageOf(await admin().post(`${LOCATIONS}/${web.id}/archive`).expect(409))).toContain(
      "précommandes",
    );
  });

  it("deux précommandes sur la dernière place lancées ensemble : une seule passe", async () => {
    const { web, tee } = await incoming(20);
    for (let round = 0; round < RACE_ROUNDS; round += 1) {
      await setCap(web, tee, round + 1).expect(204);
      const once = () => preordered(web, tee, 1);
      expect(await outcomes(once, once)).toEqual(["fulfilled", "rejected"]);
      const [quota] = await ctx.prisma.folieShopStockPreorderQuota.findMany();
      const live = await ctx.prisma.folieShopStockPreorder.count({ where: { state: "live" } });
      expect([quota?.reserved, live]).toEqual([round + 1, round + 1]);
    }
  });

  it("une précommande échue rend sa place, à la pose suivante comme au balayage", async () => {
    const { web, tee } = await incoming(2);
    await setCap(web, tee, 2).expect(204);
    await preordered(web, tee, 2, cartExpiry());
    await expect(preordered(web, tee, 1)).rejects.toThrow("épuisé ou fermé");
    clock.shiftMs = HOUR_MS;
    expect(await offered(tee)).toEqual({ "En ligne": { available: 0, preorderable: 2 } });
    await preordered(web, tee, 1, new Date(clock.now().getTime() + HOUR_MS));
    clock.shiftMs = 3 * HOUR_MS;
    const sweep = () =>
      ctx
        .http()
        .post(`${STOCK}/reservations/sweep`)
        .set("x-lfc-recompute-token", TEST_RECOMPUTE_TOKEN)
        .expect(200);
    expect(jsonBody<object>(await sweep())).toEqual({ expired: 1 });
    expect(jsonBody<object>(await sweep())).toEqual({ expired: 0 });
    expect(await ctx.prisma.folieShopStockPreorderQuota.findMany()).toMatchObject([
      { reserved: 0 },
    ]);
  });
});

describe("Folie Shop — un panier échu que rien n'a encore balayé", () => {
  /** Régression : sa propre réservation échue bloquait la ligne jusqu'au balayage. */
  it("se réserve de nouveau sous la même ligne, et la pièce n'est promise qu'une fois", async () => {
    const { web, tee } = await incoming(2);
    await stock(web, tee, 1);
    const line = await reserved(web, tee, 1, { expiresAt: cartExpiry() });
    await expect(reserved(web, tee, 1, { orderLineRef: line })).rejects.toThrow(
      "a déjà une réservation",
    );
    clock.shiftMs = HOUR_MS;
    await reserved(web, tee, 1, { orderLineRef: line });
    expect(await heldBy(line)).toEqual([{ locationId: web.id, sku: tee, quantity: 1 }]);
    expect(await held(web.id, tee)).toEqual({ onHand: 1, reserved: 1 });
    await sell(line);
    await expectBooksBalanced();
  });

  it("se précommande de nouveau, et le contingent ne compte que la seconde", async () => {
    const { web, tee } = await incoming(2);
    await setCap(web, tee, 2).expect(204);
    const line = await preordered(web, tee, 2, cartExpiry());
    clock.shiftMs = HOUR_MS;
    await ctx.app
      .get(PreorderDesk)
      .place({ orderLineRef: line, sourceId: web.id, sku: tee, quantity: 1 }, null);
    expect(await quotas()).toMatchObject([
      { reserved: 1, waiting: [{ orderLineRef: line, pieces: 1 }] },
    ]);
  });
});

describe("Folie Shop — servir les précommandes à la réception", () => {
  it("par ordre d'arrivée, la dernière en partie, et le plafond baisse avec le réservé", async () => {
    const { lyon, web, tee, item } = await incoming(10);
    await setCap(web, tee, 8).expect(204);
    const first = await preordered(web, tee, 2);
    const second = await preordered(web, tee, 3);
    const third = await preordered(web, tee, 1);
    const receiptId = await countedReceipt(lyon, item, 4, 4);
    await validate(receiptId).expect(204);

    expect(await heldBy(first)).toEqual([{ locationId: web.id, sku: tee, quantity: 2 }]);
    expect(await heldBy(second)).toEqual([{ locationId: web.id, sku: tee, quantity: 2 }]);
    expect(await heldBy(third)).toEqual([]);
    expect(await held(lyon.id, tee)).toEqual({ onHand: 0, reserved: 0 });
    expect(await held(web.id, tee)).toEqual({ onHand: 4, reserved: 4 });
    expect(await quotas()).toMatchObject([{ cap: 4, reserved: 2, incoming: 6 }]);
    // Le plafond n'a pas rendu de place sur des pièces déjà promises.
    expect(await offered(tee)).toEqual({ "En ligne": { available: 0, preorderable: 2 } });
    const moved = await movementsOf("preorder_service", receiptId);
    expect(moved.map(({ reason, delta }) => [reason, delta]).sort()).toEqual([
      ["allocate", -4],
      ["allocate", 4],
    ]);
    expect(moved.reduce((sum, { valueMillicents }) => sum + valueMillicents, 0n)).toBe(0n);

    await ctx.drain();
    const [notice] = await notices("folie_shop.preorder_unserved");
    expect(notice?.body).toContain(`« ${second} » (1), « ${third} » (1)`);
    expect(notice?.body).not.toContain(first);
    expect(await announced("folie_shop_stock_preorder.served")).toMatchObject([
      {
        payload: {
          served: [
            { orderLineRef: first, quantity: 2 },
            { orderLineRef: second, quantity: 2 },
          ],
          waiting: [
            { orderLineRef: second, quantity: 1 },
            { orderLineRef: third, quantity: 1 },
          ],
        },
      },
    ]);

    await expect(sell(second)).rejects.toThrow("attend encore 1 pièces");
    await sell(first);
    await validate(await countedReceipt(lyon, item, 6, 6)).expect(204);
    await sell(second);
    expect(await movementsOf("order_line", second)).toMatchObject([{ delta: -3 }]);
    // Servi en entier, le contingent garde les deux places encore à vendre : plus rien n'arrive, il se signale.
    expect(await quotas()).toMatchObject([
      { cap: 2, reserved: 0, incoming: 0, overpromised: true },
    ]);
    expect(await held(lyon.id, tee)).toEqual({ onHand: 4, reserved: 0 });
    await expectBooksBalanced();
  });

  it("un conteneur reçu plus court signale le contingent qui dépasse ce qui arrive encore", async () => {
    const { lyon, web, tee, item } = await incoming(5);
    await setCap(web, tee, 5).expect(204);
    const line = await preordered(web, tee, 5);
    await validate(await countedReceipt(lyon, item, 5, 2)).expect(204);
    await ctx.drain();
    const [notice] = await notices("folie_shop.preorder_overpromised");
    expect(notice?.body).toContain(`« ${line} » (3)`);
    expect(notice?.body).toContain("0 arrivent");
    // Jamais un contingent sous ses précommandes : le signal ne touche à rien.
    expect(await quotas()).toMatchObject([{ cap: 3, reserved: 3, overpromised: true }]);
    expect(await notices("folie_shop.preorder_unserved")).toEqual([]);
    await expectBooksBalanced();
  });

  it("une précommande relâchée pendant la réception ne garde rien, servie ou non", async () => {
    for (let round = 0; round < RACE_ROUNDS; round += 1) {
      await ctx.reset();
      const { lyon, web, tee, item } = await incoming(4);
      await setCap(web, tee, 4).expect(204);
      const line = await preordered(web, tee, 2);
      const receiptId = await countedReceipt(lyon, item, 4, 4);
      const [received, released] = await Promise.allSettled([
        validate(receiptId).expect(204),
        release(line),
      ]);
      expect([received.status, released.status]).toEqual(["fulfilled", "fulfilled"]);
      const kept = (await heldBy(line)).reduce((sum, { quantity }) => sum + quantity, 0);
      expect((await held(web.id, tee)).reserved).toBe(kept);
      expect(kept).toBe(0);
      expect(await ctx.prisma.folieShopStockPreorder.count({ where: { state: "live" } })).toBe(0);
      expect(await quotas()).toMatchObject([{ reserved: 0 }]);
      await expectBooksBalanced();
    }
  });

  /** Régression : la relâche lisait la précommande, la réception la servait, et la réservation née restait. */
  it("relâchée quand la réception la sert déjà, elle rend la réservation qui en naît", async () => {
    const { lyon, web, tee, item } = await incoming(4);
    await setCap(web, tee, 4).expect(204);
    const line = await preordered(web, tee, 2);
    const receiptId = await countedReceipt(lyon, item, 4, 4);
    // Le contingent tenu ici arrête la réception après l'entrée des pièces, avant leur affectation.
    const { both } = await ctx.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`
        SELECT "cap" FROM "folie_shop"."stock_preorder_quota"
        WHERE "location_id" = ${web.id} AND "item_ref" = ${tee} FOR UPDATE`;
      const received = Promise.allSettled([validate(receiptId).expect(204)]);
      await after(REACHES_LOCK_MS);
      const released = Promise.allSettled([release(line)]);
      await after(REACHES_LOCK_MS);
      return { both: Promise.all([received, released]) };
    });
    expect((await both).flat().map(({ status }) => status)).toEqual(["fulfilled", "fulfilled"]);
    expect(await heldBy(line)).toEqual([]);
    expect(await held(web.id, tee)).toEqual({ onHand: 2, reserved: 0 });
    await expectBooksBalanced();
  });

  it("des précommandes et la réception lancées ensemble : chacune servie ou en attente, et le compte est juste", async () => {
    for (let round = 0; round < RACE_ROUNDS; round += 1) {
      await ctx.reset();
      const { lyon, web, tee, item } = await incoming(20);
      await setCap(web, tee, 20).expect(204);
      const receiptId = await countedReceipt(lyon, item, 10, 10);
      const [received, ...refs] = await Promise.all([
        validate(receiptId),
        // Échelonnées, pour qu'il en tombe avant, pendant et après le service.
        ...Array.from({ length: 12 }, (_, rank) =>
          after(rank * STAGGER_MS).then(() => preordered(web, tee, 1)),
        ),
      ]);
      expect(received.status).toBe(204);
      let served = 0;
      for (const ref of refs) {
        const promised = (await heldBy(ref)).length;
        const waiting = await ctx.prisma.folieShopStockPreorder.count({
          where: { orderLineRef: ref, state: "live" },
        });
        expect(promised + waiting).toBe(1);
        served += promised;
      }
      const [quota] = await ctx.prisma.folieShopStockPreorderQuota.findMany();
      expect([quota?.cap, quota?.reserved]).toEqual([20 - served, refs.length - served]);
      expect(await held(web.id, tee)).toEqual({ onHand: served, reserved: served });
      await expectBooksBalanced();
    }
  });
});

describe("Folie Shop — les achats réduisent ce qui arrive", () => {
  const signals = async () => {
    await ctx.drain();
    return (await notices("folie_shop.preorder_overpromised")).map(({ body }) => body);
  };

  it("une ligne réduite et une commande soldée sonnent, avec les précommandes touchées", async () => {
    const { web, tee, item } = await incoming(10);
    await setCap(web, tee, 6).expect(204);
    const kept = await preordered(web, tee, 4);
    const touched = await preordered(web, tee, 2);
    const line = await ctx.prisma.folieShopPurchaseOrderLine.findFirstOrThrow();
    const order = `${PURCHASING}/orders/${item.orderId}`;
    const reduce = (pieces: number) =>
      admin().patch(`${order}/lines/${line.id}/pieces`).send({ sku: tee, pieces }).expect(204);
    await reduce(6);
    expect(await signals()).toEqual([]);
    await reduce(5);
    const [first = ""] = await signals();
    expect(first).toContain(`« ${touched} » (2)`);
    expect(first).not.toContain(kept);
    await admin().post(`${order}/close`).expect(204);
    const bodies = await signals();
    expect(bodies).toHaveLength(2);
    expect(bodies[1]).toContain(kept);
    expect(await quotas()).toMatchObject([
      { cap: 6, reserved: 6, incoming: 0, overpromised: true },
    ]);
    // Le geste de sortie reste ouvert : baisser jusqu'aux précommandes, jamais en dessous.
    await setCap(web, tee, 5).expect(409);
  });

  it("un conteneur perdu rend ses pièces à la commande ; dérouté, elles vont à un autre entrepôt", async () => {
    const { lyon, web, tee, item } = await incoming(5);
    await setCap(web, tee, 5).expect(204);
    const marseille = await created(LOCATIONS, {
      kind: "warehouse",
      name: "Entrepôt de Marseille",
    });
    const container = async () => {
      const id = await created(`${PURCHASING}/shipments`, {
        ...{ reference: `MSKU-${lineRef().slice(-6)}`, carrier: null },
        ...{ destinationLocationId: lyon.id, expectedArrivalOn: addDays(TODAY, 20) },
      });
      const path = `${PURCHASING}/shipments/${id}`;
      await admin().put(`${path}/lines/${item.itemId}`).send({ pieces: 5 }).expect(204);
      await admin().post(`${path}/depart`).send({ departedOn: TODAY }).expect(204);
      return path;
    };
    await admin()
      .post(`${await container()}/lost`)
      .expect(204);
    expect(await signals()).toEqual([]);
    expect(await announced("folie_shop_shipment.lost")).toHaveLength(1);
    await admin()
      .patch(`${await container()}/destination`)
      .send({ destinationLocationId: marseille })
      .expect(204);
    expect(await signals()).toHaveLength(1);
    const deliveries = await ctx.prisma.outboxDelivery.findMany({
      where: { subscriber: { startsWith: "folie-shop-stock." } },
    });
    expect(deliveries.map(({ subscriber }) => subscriber).sort()).toEqual([
      "folie-shop-stock.review-preorders-on-shipment-lost",
      "folie-shop-stock.review-preorders-on-shipment-rerouted",
    ]);
    expect(deliveries.every(({ deliveredAt }) => deliveredAt !== null)).toBe(true);
  });

  /** Régression : annuler une commande passée vidait l'à venir sans prévenir personne. */
  it("une commande annulée sonne, avec les précommandes touchées", async () => {
    const { web, tee, item } = await incoming(5);
    await setCap(web, tee, 5).expect(204);
    const line = await preordered(web, tee, 2);
    await admin().post(`${PURCHASING}/orders/${item.orderId}/cancel`).expect(204);
    const bodies = await signals();
    expect(bodies).toHaveLength(1);
    expect(bodies[0]).toContain(`« ${line} » (2)`);
    expect(await quotas()).toMatchObject([{ cap: 5, incoming: 0, overpromised: true }]);
  });

  it("une ligne réduite à zéro sonne", async () => {
    const { web, tee, item } = await incoming(5);
    await setCap(web, tee, 5).expect(204);
    const line = await ctx.prisma.folieShopPurchaseOrderLine.findFirstOrThrow();
    await admin()
      .patch(`${PURCHASING}/orders/${item.orderId}/lines/${line.id}/pieces`)
      .send({ sku: tee, pieces: 0 })
      .expect(204);
    expect(await signals()).toHaveLength(1);
  });

  it("un conteneur annulé rend ses pièces à l'entrepôt de la commande : celui qu'il visait sonne", async () => {
    const { tee, item } = await incoming(5);
    const marseille = {
      id: await created(LOCATIONS, { kind: "warehouse", name: "Entrepôt de Marseille" }),
      bin: "",
    };
    const web = {
      id: await created(`${LOCATIONS}/online`, { name: "Web Marseille", hostId: marseille.id }),
      bin: "",
    };
    const shipment = await created(`${PURCHASING}/shipments`, {
      ...{ reference: "MSKU-ANNULE", carrier: null },
      ...{ destinationLocationId: marseille.id, expectedArrivalOn: addDays(TODAY, 20) },
    });
    const path = `${PURCHASING}/shipments/${shipment}`;
    await admin().put(`${path}/lines/${item.itemId}`).send({ pieces: 5 }).expect(204);
    await setCap(web, tee, 5).expect(204);
    await admin().post(`${path}/cancel`).expect(204);
    const bodies = await signals();
    expect(bodies).toHaveLength(1);
    expect(bodies[0]).toContain("Entrepôt de Marseille");
  });

  it("un article sans contingent ne sonne jamais", async () => {
    const { lyon, web, tee, item } = await incoming(5);
    await stock(web, tee, 1);
    await validate(await countedReceipt(lyon, item, 5, 5)).expect(204);
    expect(await signals()).toEqual([]);
    expect(await held(lyon.id, tee)).toEqual({ onHand: 5, reserved: 0 });
  });
});
