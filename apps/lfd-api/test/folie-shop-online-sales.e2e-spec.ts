/**
 * E2E de la **porte de la vente en ligne** de la Folie Shop — réserver, relâcher
 * et vendre une ligne de commande, les sources ouvertes au web, leur stock de
 * sécurité et le réacheminement (`documentation/folie-shop/plan-stock.md`,
 * § 5.4, § 7.4, § 11, lot S9).
 *
 * La boutique n'existe pas encore : ces e2e jouent son rôle par les portes que
 * le stock publie. Ce qu'aucun test unitaire ne peut prouver : le stock de
 * sécurité tient sous deux réservations web lancées ensemble ; une ligne vendue
 * deux fois ensemble ne sort qu'une fois ; un constat déplace une commande dans
 * sa propre transaction, sans jamais laisser une pièce promise deux fois.
 */
import { instantToLocal } from "@lfd/contracts";

import {
  EXIT_REASONS,
  type ExitReason,
} from "../src/folie-shop/stock/ledger/domain/movement-reasons.js";
import { MediaStore } from "../src/platform/storage/media-store.js";
import { seedDriverRole, staffWithRole } from "./delivery-driver-scene.js";
import { ADMIN_VERIFIER_OVERRIDE } from "./delivery-rounds-scene.js";
import { bootstrapE2e, jsonBody, type E2eContext } from "./e2e-harness.js";
import {
  cartExpiry,
  lineRef,
  onlineScene,
  outcomes,
  RACE_ROUNDS,
  WEB_SOURCES,
} from "./folie-shop-online-scene.js";
import { purchasingScene } from "./folie-shop-purchasing-scene.js";
import { messageOf, STOCK, stockScene, TRANSFERS } from "./folie-shop-stock-scene.js";
import { InMemoryMediaStore } from "./in-memory-media-store.js";

const TODAY = instantToLocal(new Date()).day;
/** Lue sur le registre : `no-shelf-literals` prend ce mot, écrit ici, pour l'ancien rayon salé. */
const ONLINE_SALE: ExitReason = EXIT_REASONS[2];
const SHOP_SALES = `${STOCK}/shop-sales`;

let ctx: E2eContext;

/** Une personne de l'équipe, sans aucun droit sur la Folie Shop. */
async function outsider() {
  await seedDriverRole(ctx);
  return staffWithRole(ctx, "e2e-livreur");
}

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
const { admin, created, warehouse, shop, online, stock, held, prepared } = scene;
const { openCount, counted, finish, readCount, threshold, expectBooksBalanced } = scene;
const {
  desk,
  reserved,
  openShop,
  offered,
  heldBy,
  movementsOf,
  notices,
  announced,
  release,
  sell,
} = onlineScene(() => ctx);
const { skus } = purchasingScene(() => ctx);

const sku = async (): Promise<string> => (await skus(1))[0] ?? "";

const sellAtTill = (shopId: string, sold: string, quantity: number) =>
  created(SHOP_SALES, {
    ...{ locationId: shopId, soldOn: TODAY, supplement: false },
    lines: [{ sku: sold, quantity }],
  });

/** L'en-ligne de l'entrepôt de Lyon et la boutique Bellecour, avec ces pièces. */
async function shelves(pieces: { readonly web: number; readonly shop: number }) {
  const lyon = await warehouse();
  const web = await online(lyon);
  const bellecour = await shop();
  const tee = await sku();
  if (pieces.web > 0) {
    await stock(web, tee, pieces.web, 1_000n);
  }
  if (pieces.shop > 0) {
    await stock(bellecour, tee, pieces.shop, 1_000n);
  }
  return { lyon, web, bellecour, tee };
}

describe("Folie Shop — réserver et vendre une ligne de commande", () => {
  it("réserve, vend une fois, et la pièce sort avec sa valeur sous la ligne de commande", async () => {
    const { web, tee } = await shelves({ web: 3, shop: 0 });
    const line = await reserved(web, tee, 2, { expiresAt: cartExpiry() });
    expect(await offered(tee)).toEqual({ "En ligne": 1 });
    await sell(line);
    await sell(line);
    expect(await held(web.id, tee)).toEqual({ onHand: 1, reserved: 0 });
    // 2 × 1000 ÷ 3 = 666,7.
    expect(await movementsOf("order_line", line)).toEqual([
      {
        ...{ itemRef: tee, locationId: web.id, binId: web.bin },
        ...{ reason: ONLINE_SALE, delta: -2, valueMillicents: -667n },
      },
    ]);
    await expect(reserved(web, tee, 1, { orderLineRef: line })).rejects.toThrow("déjà partie");
    expect(await expectBooksBalanced()).toBe(333n);
  });

  it("deux ventes de la même ligne lancées ensemble ne la font partir qu'une fois", async () => {
    const { web, tee } = await shelves({ web: 20, shop: 0 });
    for (let round = 0; round < RACE_ROUNDS; round += 1) {
      const line = await reserved(web, tee, 1);
      expect(
        await outcomes(
          () => sell(line),
          () => sell(line),
        ),
      ).toEqual(["fulfilled", "fulfilled"]);
      expect(await movementsOf("order_line", line)).toHaveLength(1);
    }
    expect(await held(web.id, tee)).toEqual({ onHand: 20 - RACE_ROUNDS, reserved: 0 });
    await expectBooksBalanced();
  });

  it("deux réservations de la même ligne lancées ensemble n'en laissent qu'une", async () => {
    const { web, tee } = await shelves({ web: 20, shop: 0 });
    for (let round = 0; round < RACE_ROUNDS; round += 1) {
      const orderLineRef = lineRef();
      const once = () => reserved(web, tee, 1, { orderLineRef });
      expect(await outcomes(once, once)).toEqual(["fulfilled", "rejected"]);
    }
    expect(await held(web.id, tee)).toEqual({ onHand: 20, reserved: RACE_ROUNDS });
  });

  it("un kit virtuel sort un mouvement par composant, et se réserve tout ou rien", async () => {
    const web = await online(await warehouse());
    const [kit = "", mug = "", tee = ""] = await skus(3);
    await created(`${STOCK}/kit-recipes`, {
      ...{ kitSku: kit, mode: "virtual" },
      components: [
        { sku: mug, quantity: 1 },
        { sku: tee, quantity: 2 },
      ],
    });
    await stock(web, mug, 5, 500n);
    await stock(web, tee, 5, 2_000n);
    expect(await offered(kit)).toEqual({ "En ligne": 2 });
    await expect(reserved(web, kit, 3)).rejects.toThrow(tee);
    expect(await held(web.id, mug)).toEqual({ onHand: 5, reserved: 0 });
    const line = await reserved(web, kit, 2);
    await sell(line);
    const moved = await movementsOf("order_line", line);
    expect(
      moved.map(({ itemRef, delta, valueMillicents }) => [itemRef, delta, valueMillicents]),
    ).toEqual(
      [
        [mug, -2, -200n],
        [tee, -4, -1_600n],
      ].sort(([a], [b]) => (String(a) < String(b) ? -1 : 1)),
    );
    expect(await expectBooksBalanced()).toBe(700n);
  });

  it("relâche plusieurs lignes ensemble, et rejouée ne rend rien de plus", async () => {
    const { web, tee } = await shelves({ web: 5, shop: 0 });
    const lines = [await reserved(web, tee, 2), await reserved(web, tee, 1)];
    await release(...lines);
    await release(...lines);
    expect(await held(web.id, tee)).toEqual({ onHand: 5, reserved: 0 });
    await expect(sell(lines[0] ?? "")).rejects.toThrow("plus aucune réservation");
  });

  it("une vente part d'où la pièce a été prise, et une quantité qui ne dit pas la réservation est refusée", async () => {
    const { lyon, web, tee } = await shelves({ web: 2, shop: 0 });
    const aisle = { id: web.id, bin: await scene.addBin(lyon.id, "A-01") };
    await stock(aisle, tee, 2, 100n);
    const line = await reserved(web, tee, 2);
    const from = (quantity: number) => [
      { sku: tee, locationId: web.id, binId: aisle.bin, quantity },
    ];
    await expect(sell(line, from(1))).rejects.toThrow("réservés");
    await sell(line, from(2));
    expect(await movementsOf("order_line", line)).toMatchObject([{ binId: aisle.bin, delta: -2 }]);
    await expectBooksBalanced();
  });
});

describe("Folie Shop — les boutiques ouvertes au web", () => {
  it("naissent fermées, avec deux pièces de sécurité, et s'ouvrent au réglage", async () => {
    const { web, bellecour, tee } = await shelves({ web: 1, shop: 5 });
    const list = async () =>
      jsonBody<readonly object[]>(await admin().get(WEB_SOURCES).expect(200));
    expect(await list()).toEqual([
      {
        ...{ locationId: bellecour.id, locationName: "Boutique Bellecour" },
        ...{ pickup: false, shipping: false, priority: 1, safetyStock: 2 },
      },
    ]);
    expect(await offered(tee)).toEqual({ "En ligne": 1 });
    await expect(reserved(bellecour, tee, 1)).rejects.toThrow("n'expédie pas");

    await openShop(bellecour, { shipping: false }).expect(204);
    expect(await offered(tee)).toEqual({ "En ligne": 1, "Boutique Bellecour": 3 });
    await expect(reserved(bellecour, tee, 1)).rejects.toThrow("n'expédie pas");
    await expect(reserved(web, tee, 1, { delivery: "pickup" })).rejects.toThrow("retrait");
    const line = await reserved(bellecour, tee, 3, { delivery: "pickup" });
    expect(await offered(tee)).toEqual({ "En ligne": 1, "Boutique Bellecour": 0 });
    await sell(line);
    expect(await held(bellecour.id, tee)).toEqual({ onHand: 2, reserved: 0 });
    await expectBooksBalanced();
  });

  it("refuse un entrepôt, un nombre faux, et qui n'a pas le droit du stock", async () => {
    const { lyon, bellecour } = await shelves({ web: 0, shop: 0 });
    expect(messageOf(await openShop(lyon).expect(409))).toContain("n'est pas une boutique");
    await openShop(bellecour, { safetyStock: -1 }).expect(400);
    await openShop(bellecour, { priority: 1.5 }).expect(400);
    const { agent } = await outsider();
    await agent.get(WEB_SOURCES).expect(403);
  });

  it("la sécurité ne vaut que pour le web : un transfert prend ce que le web ne voit pas", async () => {
    const { lyon, bellecour, tee } = await shelves({ web: 0, shop: 3 });
    await openShop(bellecour).expect(204);
    await expect(reserved(bellecour, tee, 2)).rejects.toThrow("il n'en reste que 1");
    await scene.transit();
    await prepared(bellecour, lyon, { [tee]: 3 }, false);
    expect(await held(bellecour.id, tee)).toEqual({ onHand: 3, reserved: 3 });
  });

  it("un article qui arrive après le réglage a déjà sa sécurité", async () => {
    const { bellecour } = await shelves({ web: 0, shop: 0 });
    await openShop(bellecour).expect(204);
    const tee = "SKU-ARRIVE-APRES";
    await stock(bellecour, tee, 2);
    await expect(reserved(bellecour, tee, 1)).rejects.toThrow("il n'en reste que 0");
  });

  it("deux réservations web lancées ensemble n'entament jamais le stock de sécurité", async () => {
    const { bellecour, tee } = await shelves({ web: 0, shop: 3 });
    await openShop(bellecour).expect(204);
    for (let round = 0; round < RACE_ROUNDS; round += 1) {
      const lines = [lineRef(), lineRef()];
      expect(
        await outcomes(
          ...lines.map((orderLineRef) => () => reserved(bellecour, tee, 1, { orderLineRef })),
        ),
      ).toEqual(["fulfilled", "rejected"]);
      expect(await held(bellecour.id, tee)).toEqual({ onHand: 3, reserved: 1 });
      await release(...lines);
    }
  });

  it("une réservation web et un transfert lancés ensemble : jamais plus de pièces promises que présentes", async () => {
    const { lyon, bellecour, tee } = await shelves({ web: 0, shop: 3 });
    await scene.transit();
    await openShop(bellecour).expect(204);
    for (let round = 0; round < RACE_ROUNDS; round += 1) {
      const orderLineRef = lineRef();
      const transfer: string[] = [];
      await Promise.allSettled([
        reserved(bellecour, tee, 1, { orderLineRef }),
        prepared(bellecour, lyon, { [tee]: 2 }, false).then((id) => transfer.push(id)),
      ]);
      const { onHand, reserved: promised } = await held(bellecour.id, tee);
      expect(promised).toBeLessThanOrEqual(onHand);
      // Une commande web n'est passée que si elle laissait la sécurité au moment de sa pose.
      expect([1, 2, 3]).toContain(promised);
      await release(orderLineRef);
      for (const id of transfer) {
        await admin().post(`${TRANSFERS}/${id}/cancel`).expect(204);
      }
    }
  });
});

describe("Folie Shop — réacheminer une commande en ligne", () => {
  it("une vente de boutique prend la pièce promise : la commande repart du web, dans la même transaction", async () => {
    const { web, bellecour, tee } = await shelves({ web: 1, shop: 3 });
    await openShop(bellecour).expect(204);
    const line = await reserved(bellecour, tee, 1, { delivery: "pickup", expiresAt: cartExpiry() });
    await sellAtTill(bellecour.id, tee, 3);
    expect(await heldBy(line)).toEqual([{ locationId: web.id, sku: tee, quantity: 1 }]);
    expect(await held(bellecour.id, tee)).toEqual({ onHand: 0, reserved: 0 });

    await ctx.drain();
    expect(await notices("folie_shop.order_line_rerouted")).toMatchObject([
      { subject: "Commande en ligne réacheminée vers « En ligne »" },
    ]);
    expect(await announced("folie_shop_stock.order_line_rerouted")).toMatchObject([
      {
        payload: {
          ...{ subjectId: line, originLocationId: bellecour.id, destinationLocationId: web.id },
          lines: [{ sku: tee, quantity: 1 }],
        },
      },
    ]);
    await sell(line);
    expect(await movementsOf("order_line", line)).toMatchObject([{ locationId: web.id }]);
    await expectBooksBalanced();
  });

  it("sans autre source, la réservation est perdue et l'équipe l'apprend par le nom de la ligne", async () => {
    const { bellecour, tee } = await shelves({ web: 0, shop: 3 });
    const croixRousse = await shop("Boutique Croix-Rousse");
    await stock(croixRousse, tee, 2);
    await openShop(bellecour).expect(204);
    // Deux pièces, et deux de sécurité : elle n'a rien à offrir au web.
    await openShop(croixRousse).expect(204);
    const line = await reserved(bellecour, tee, 1);
    const id = await sellAtTill(bellecour.id, tee, 3);
    expect(await heldBy(line)).toEqual([]);
    const sales = jsonBody<{ releasedHolders: readonly string[] }>(
      await admin().get(`${SHOP_SALES}/${id}`).expect(200),
    );
    expect(sales.releasedHolders).toEqual([
      `la ligne de commande « ${line} » (aucune autre source)`,
    ]);
    await ctx.drain();
    const [notice] = await notices("folie_shop.stock_promise_released");
    expect(notice?.subject).toContain(line);
    expect(await announced("folie_shop_stock.order_line_unserved")).toHaveLength(1);
    await expect(sell(line)).rejects.toThrow("plus aucune réservation");
    await expectBooksBalanced();
  });

  it("un inventaire de l'entrepôt qui prend au web envoie la commande à la boutique prioritaire", async () => {
    const { lyon, web, bellecour, tee } = await shelves({ web: 2, shop: 4 });
    const croixRousse = await shop("Boutique Croix-Rousse");
    await stock(croixRousse, tee, 4);
    await openShop(bellecour, { priority: 2 }).expect(204);
    await openShop(croixRousse, { priority: 1, pickup: false }).expect(204);
    await threshold(1_000_000);
    const old = await reserved(web, tee, 1);
    const recent = await reserved(web, tee, 1);
    const count = await openCount(lyon.id, { kind: "items", skus: [tee] });
    await counted(count, lyon.bin, tee, 1).expect(204);
    await finish(count).expect(204);
    // La plus récente tombe, l'ancienne garde sa pièce.
    expect(await heldBy(old)).toEqual([{ locationId: web.id, sku: tee, quantity: 1 }]);
    expect(await heldBy(recent)).toEqual([{ locationId: croixRousse.id, sku: tee, quantity: 1 }]);
    expect((await readCount(count)).releasedHolders).toEqual([
      `la ligne de commande « ${recent} » (repart de « Boutique Croix-Rousse »)`,
    ]);
    await expectBooksBalanced();
  });

  it("un kit repart en entier ou pas du tout", async () => {
    const lyon = await warehouse();
    const web = await online(lyon);
    const bellecour = await shop();
    const [kit = "", mug = "", tee = ""] = await skus(3);
    await created(`${STOCK}/kit-recipes`, {
      ...{ kitSku: kit, mode: "virtual" },
      components: [
        { sku: mug, quantity: 1 },
        { sku: tee, quantity: 1 },
      ],
    });
    await stock(bellecour, mug, 1);
    await stock(bellecour, tee, 1);
    await stock(web, mug, 1);
    await openShop(bellecour, { safetyStock: 0 }).expect(204);
    const line = await reserved(bellecour, kit, 1);
    await sellAtTill(bellecour.id, mug, 1);
    expect(await heldBy(line)).toEqual([]);
    expect(await held(web.id, mug)).toEqual({ onHand: 1, reserved: 0 });
    expect(await held(bellecour.id, tee)).toEqual({ onHand: 1, reserved: 0 });
    await expectBooksBalanced();
  });

  it("une vente de boutique et des réservations web lancées ensemble ne s'interbloquent pas", async () => {
    // Cinq pièces au comptoir par tour, et une de plus quand la ligne part avant la relâche.
    const { web, bellecour, tee } = await shelves({ web: 30, shop: 6 * RACE_ROUNDS + 1 });
    await openShop(bellecour, { safetyStock: 0 }).expect(204);
    for (let round = 0; round < RACE_ROUNDS; round += 1) {
      const line = await reserved(bellecour, tee, 1);
      const results = await Promise.allSettled([
        created(SHOP_SALES, {
          ...{ locationId: bellecour.id, soldOn: TODAY, supplement: round > 0 },
          lines: [{ sku: tee, quantity: 5 }],
        }),
        reserved(web, tee, 1),
        sell(line),
        desk().release([line]),
      ]);
      const reasons = results.flatMap((one) =>
        one.status === "rejected" ? [String(one.reason)] : [],
      );
      expect(reasons.join(" ")).not.toContain("deadlock");
      const sold = await movementsOf("order_line", line);
      expect((await heldBy(line)).length + sold.length).toBeLessThanOrEqual(1);
      // Rendue : partie entre-temps, ou plus rien de promis, nulle part.
      expect(results[3].status).toBe("fulfilled");
      expect(await heldBy(line)).toEqual([]);
    }
    await expectBooksBalanced();
  });
});
