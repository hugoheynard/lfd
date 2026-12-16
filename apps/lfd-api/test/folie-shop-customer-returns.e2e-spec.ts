/**
 * E2E des **retours clients** de la Folie Shop — le contrôle à l'entrepôt, la
 * valeur rendue, la quarantaine (`documentation/folie-shop/plan-stock.md`,
 * § 7.3, lot S9).
 *
 * Ce qu'aucun test unitaire ne peut prouver : une pièce rentre avec la valeur
 * que le registre avait notée à sa sortie, même si le coût moyen a changé
 * depuis ; deux retours de la même pièce lancés ensemble n'en rendent qu'une ;
 * la base refuse de réécrire un retour et de dépasser le vendu.
 */
import { MediaStore } from "../src/platform/storage/media-store.js";
import { seedDriverRole, staffWithRole } from "./delivery-driver-scene.js";
import { ADMIN_VERIFIER_OVERRIDE } from "./delivery-rounds-scene.js";
import { bootstrapE2e, jsonBody, type E2eContext } from "./e2e-harness.js";
import { onlineScene, RACE_ROUNDS } from "./folie-shop-online-scene.js";
import { purchasingScene } from "./folie-shop-purchasing-scene.js";
import {
  LOCATIONS,
  messageOf,
  STOCK,
  STOCK_VALUE,
  stockScene,
  statuses,
  type Place,
} from "./folie-shop-stock-scene.js";
import { InMemoryMediaStore } from "./in-memory-media-store.js";
import { freshIntent, INTENT_KEY } from "./intent-key.js";

const RETURNS = `${STOCK}/customer-returns`;
const RETURN_VALUES = `${STOCK_VALUE}/customer-returns`;

type Verdict = "restocked" | "damaged" | "lost";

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

const { admin, created, warehouse, shop, online, stock, held, expectBooksBalanced } = stockScene(
  () => ctx,
);
const { reserved, openShop, movementsOf, announced, sell } = onlineScene(() => ctx);
const { skus } = purchasingScene(() => ctx);

const quarantine = async (host: Place): Promise<string> =>
  created(`${LOCATIONS}/quarantine`, { name: "Quarantaine", hostId: host.id });

const giveBack = (
  orderLineRef: string,
  at: Place,
  pieces: readonly (readonly [string, Verdict, number])[],
  intent = freshIntent(),
) =>
  admin()
    .post(RETURNS)
    .set(INTENT_KEY, intent)
    .send({
      ...{ orderLineRef, warehouseId: at.id },
      pieces: pieces.map(([sku, verdict, quantity]) => ({ sku, verdict, quantity })),
    });

/** Une ligne de sept pièces, sorties pour 10 001 millicentimes, d'un stock vidé. */
async function soldLine(quantity = 7, value = 10_001n) {
  const lyon = await warehouse();
  const web = await online(lyon);
  const [tee = ""] = await skus(1);
  await stock(web, tee, quantity, value);
  const line = await reserved(web, tee, quantity);
  await sell(line);
  return { lyon, web, tee, line };
}

describe("Folie Shop — un retour client", () => {
  it("refuse proprement une ligne de commande qui n'a rien fait sortir", async () => {
    const lyon = await warehouse();
    const refused = await giveBack("ORDER-9-LINE-1", lyon, [["TEE", "restocked", 1]]).expect(404);
    expect(messageOf(refused)).toContain("Aucune pièce n'est partie");
    expect(await ctx.prisma.folieShopStockDocumentCounter.count()).toBe(0);
  });

  it("rend la valeur sortie au prorata, au millicentime, la dernière pièce au reste exact", async () => {
    const { lyon, web, tee, line } = await soldLine();
    const quarantaine = await quarantine(lyon);
    // Le coût moyen a changé depuis : la valeur rendue vient de la sortie, pas de lui.
    await stock(lyon, tee, 1, 999_999n);
    const ids: string[] = [];
    for (const pieces of [
      [
        [tee, "restocked", 1],
        [tee, "damaged", 1],
      ],
      [[tee, "restocked", 2]],
      [[tee, "restocked", 2]],
      [[tee, "damaged", 1]],
    ] as const) {
      ids.push(jsonBody<{ id: string }>(await giveBack(line, lyon, pieces).expect(201)).id);
    }
    const values: bigint[] = [];
    for (const id of ids) {
      for (const { valueMillicents } of await movementsOf("customer_return", id)) {
        values.push(valueMillicents);
      }
    }
    // 10001 ÷ 7 = 1428,7 : cumuls 1429, 2857, 5715, 8572, 10001.
    expect(values.reduce((sum, value) => sum + value, 0n)).toBe(10_001n);
    expect([...values].sort((a, b) => Number(a - b))).toEqual([
      1_428n,
      1_429n,
      1_429n,
      2_857n,
      2_858n,
    ]);
    expect(await held(web.id, tee)).toEqual({ onHand: 5, reserved: 0 });
    expect(await held(quarantaine, tee)).toEqual({ onHand: 2, reserved: 0 });
    expect(await expectBooksBalanced()).toBe(1_010_000n);

    expect(messageOf(await giveBack(line, lyon, [[tee, "restocked", 1]]).expect(409))).toContain(
      "il n'en reste que 0",
    );
    const value = jsonBody<{ valueMillicents: string }>(
      await admin()
        .get(`${RETURN_VALUES}/${ids[0] ?? ""}`)
        .expect(200),
    );
    expect(value.valueMillicents).toBe("2857");
    const read = jsonBody<object>(
      await admin()
        .get(`${RETURNS}/${ids[0] ?? ""}`)
        .expect(200),
    );
    expect(read).toMatchObject({
      ...{ orderLineRef: line, warehouse: { id: lyon.id } },
      reference: expect.stringMatching(/^RC-\d{4}-0001$/u) as string,
    });
    expect(JSON.stringify(read)).not.toContain("illicents");
    const listed = jsonBody<readonly object[]>(
      await admin().get(`${RETURNS}?orderLineRef=${line}`).expect(200),
    );
    expect(listed).toHaveLength(4);
  });

  it("une pièce perdue n'écrit aucun mouvement, s'annonce, et se rend si elle finit par arriver", async () => {
    const { lyon, web, tee, line } = await soldLine(2, 301n);
    const { id } = jsonBody<{ id: string }>(
      await giveBack(line, lyon, [
        [tee, "restocked", 1],
        [tee, "lost", 1],
      ]).expect(201),
    );
    expect(await movementsOf("customer_return", id)).toHaveLength(1);
    expect(await announced("folie_shop_stock.returned")).toMatchObject([
      {
        payload: {
          ...{ subjectId: id, orderLineRef: line, warehouseId: lyon.id },
          lines: [
            { sku: tee, returnVerdict: "restocked", quantity: 1 },
            { sku: tee, returnVerdict: "lost", quantity: 1 },
          ],
        },
      },
    ]);
    await giveBack(line, lyon, [[tee, "restocked", 1]]).expect(201);
    expect(await held(web.id, tee)).toEqual({ onHand: 2, reserved: 0 });
    expect(await expectBooksBalanced()).toBe(301n);
  });

  it("une vente de boutique rentre à l'entrepôt, et une du web aussi s'il n'héberge pas d'en-ligne", async () => {
    const { tee, line } = await soldLine(1, 100n);
    const marseille = {
      id: await created(LOCATIONS, { kind: "warehouse", name: "Entrepôt de Marseille" }),
      bin: "",
    };
    await giveBack(line, marseille, [[tee, "restocked", 1]]).expect(201);
    expect(await held(marseille.id, tee)).toEqual({ onHand: 1, reserved: 0 });

    const bellecour = await shop();
    await openShop(bellecour, { safetyStock: 0 }).expect(204);
    await stock(bellecour, tee, 1, 200n);
    const fromShop = await reserved(bellecour, tee, 1);
    await sell(fromShop);
    const lyon = {
      id: (
        await ctx.prisma.folieShopStockLocation.findFirstOrThrow({
          where: { name: "Entrepôt de Lyon" },
        })
      ).id,
      bin: "",
    };
    await giveBack(fromShop, lyon, [[tee, "restocked", 1]]).expect(201);
    expect(await held(lyon.id, tee)).toEqual({ onHand: 1, reserved: 0 });
    expect(
      messageOf(await giveBack(fromShop, bellecour, [[tee, "lost", 1]]).expect(409)),
    ).toContain("n'est pas un entrepôt");
    await expectBooksBalanced();
  });

  it("un kit virtuel se contrôle composant par composant", async () => {
    const lyon = await warehouse();
    const web = await online(lyon);
    const [kit = "", mug = "", tee = ""] = await skus(3);
    await created(`${STOCK}/kit-recipes`, {
      ...{ kitSku: kit, mode: "virtual" },
      components: [
        { sku: mug, quantity: 1 },
        { sku: tee, quantity: 2 },
      ],
    });
    await stock(web, mug, 1, 77n);
    await stock(web, tee, 2, 101n);
    const line = await reserved(web, kit, 1);
    await sell(line);
    expect(messageOf(await giveBack(line, lyon, [[kit, "restocked", 1]]).expect(409))).toContain(
      "n'est pas parti avec",
    );
    await giveBack(line, lyon, [
      [mug, "lost", 1],
      [tee, "restocked", 1],
    ]).expect(201);
    expect(await held(web.id, tee)).toEqual({ onHand: 1, reserved: 0 });
    expect(await expectBooksBalanced()).toBe(51n);
  });

  it("l'abîmé demande une quarantaine, et une seule ; la valeur demande son droit", async () => {
    const { lyon, tee, line } = await soldLine(1, 10n);
    await giveBack(line, lyon, [[tee, "damaged", 1]]).expect(409);
    await giveBack(line, lyon, []).expect(400);
    await giveBack(line, lyon, [[tee, "restocked", 0]]).expect(400);
    const { agent } = await outsider();
    await agent.get(`${RETURN_VALUES}/x`).expect(403);
    await agent.get(RETURNS).expect(403);
    expect(await ctx.prisma.folieShopStockCustomerReturn.count()).toBe(0);
  });

  it("deux retours de la même pièce lancés ensemble n'en rendent qu'une", async () => {
    for (let round = 0; round < RACE_ROUNDS; round += 1) {
      await ctx.reset();
      const { lyon, web, tee, line } = await soldLine(1, 333n);
      const both = await Promise.all([
        giveBack(line, lyon, [[tee, "restocked", 1]]),
        giveBack(line, lyon, [[tee, "restocked", 1]]),
      ]);
      expect(statuses(both)).toEqual([201, 409]);
      expect(await held(web.id, tee)).toEqual({ onHand: 1, reserved: 0 });
      expect(await expectBooksBalanced()).toBe(333n);
    }
  });

  it("le même envoi rejoué ne rend rien de plus, et la base fige le document", async () => {
    const { lyon, web, tee, line } = await soldLine(3, 300n);
    const intent = freshIntent();
    const first = jsonBody<object>(
      await giveBack(line, lyon, [[tee, "restocked", 1]], intent).expect(201),
    );
    const again = await giveBack(line, lyon, [[tee, "restocked", 1]], intent).expect(201);
    expect(jsonBody<object>(again)).toEqual(first);
    expect(await held(web.id, tee)).toEqual({ onHand: 1, reserved: 0 });
    const { prisma } = ctx;
    await expect(
      prisma.$executeRaw`UPDATE "folie_shop"."stock_customer_return" SET "received_by" = 'x'`,
    ).rejects.toThrow("constat");
    await expect(
      prisma.$executeRaw`UPDATE "folie_shop"."stock_order_line_sale_item" SET "returned" = 4`,
    ).rejects.toThrow("stock_order_line_sale_item_returned");
    await expect(
      prisma.$executeRaw`DELETE FROM "folie_shop"."stock_order_line_sale_item"`,
    ).rejects.toThrow("ne s'efface pas");
  });
});
