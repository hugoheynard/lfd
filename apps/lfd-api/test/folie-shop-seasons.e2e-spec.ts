/**
 * E2E des **saisons et de leur budget d'achat** de la Folie Shop
 * (`documentation/folie-shop/plan-stock.md`, § 10.3 bis).
 *
 * Ce que ces e2e éprouvent et qu'aucun test unitaire ne peut prouver : l'engagé
 * se relit des commandes et des conteneurs, et le reçu des réceptions, sans
 * qu'une pièce compte deux fois ; deux commandes passées ensemble ne dépassent
 * pas le budget à l'insu l'une de l'autre ; la base garde la trace d'un
 * dépassement et la saison d'une commande passée.
 */
import { addDays, instantToLocal } from "@lfd/contracts";

import { MediaStore } from "../src/platform/storage/media-store.js";
import { staffWithRole } from "./delivery-driver-scene.js";
import { ADMIN_VERIFIER_OVERRIDE } from "./delivery-rounds-scene.js";
import { bootstrapE2e, jsonBody, type E2eContext } from "./e2e-harness.js";
import { purchasingScene, PURCHASING } from "./folie-shop-purchasing-scene.js";
import { messageOf, STOCK, statuses, stockScene } from "./folie-shop-stock-scene.js";
import { InMemoryMediaStore } from "./in-memory-media-store.js";
import { freshIntent, INTENT_KEY } from "./intent-key.js";

const SEASONS = `${PURCHASING}/seasons`;
const BUDGETS = `${PURCHASING}/season-budgets`;
const ORDERS = `${PURCHASING}/orders`;
const RACE_ROUNDS = 6;
const TODAY = instantToLocal(new Date()).day;
const PE: object = {
  ...{ code: "PE27", buyingFrom: addDays(TODAY, -30), buyingTo: addDays(TODAY, 60) },
  ...{ salesFrom: addDays(TODAY, 30), salesTo: addDays(TODAY, 180) },
};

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

const { admin, created, warehouse, shop, stock, otherAdmin, expectBooksBalanced } = stockScene(
  () => ctx,
);
const { supplier, skus, received } = purchasingScene(() => ctx);

interface BudgetRead {
  readonly categories: readonly {
    readonly categoryId: string | null;
    readonly budgetCents: number | null;
    readonly engagedCents: number;
    readonly receivedCents: number;
    readonly remainingCents: number | null;
    readonly missingRates: readonly string[];
  }[];
}

const budgetOf = async (seasonId: string) =>
  jsonBody<BudgetRead>(await admin().get(`${BUDGETS}/${seasonId}`).expect(200)).categories;

/** Une saison, un budget en euros pour les mugs, un fournisseur en dollars, un entrepôt. */
async function scene(budgetCents: number) {
  const [seasonId, lyon, supplierId] = [
    await created(SEASONS, PE),
    await warehouse(),
    await supplier(),
  ];
  const [sku = ""] = await skus(1);
  const variant = await ctx.prisma.folieShopVariant.findUniqueOrThrow({
    where: { sku },
    select: { product: { select: { categoryId: true } } },
  });
  const { categoryId } = variant.product;
  await admin()
    .put(`${BUDGETS}/${seasonId}/categories/${categoryId}`)
    .send({ budgetCents })
    .expect(204);
  const rate = (perEuro: string | null) =>
    admin().put(`${BUDGETS}/${seasonId}/rates/USD`).send({ perEuro }).expect(204);
  /** Un brouillon chiffré de la saison : `pieces` à 5,00 $. */
  async function order(pieces: number, inSeason = true): Promise<string> {
    const id = await created(ORDERS, {
      ...{ supplierId, destinationLocationId: lyon.id, estimatedArrivalOn: null },
      ...{ supplierReference: null, ...(inSeason ? { seasonId } : {}) },
    });
    const lineId = await created(`${ORDERS}/${id}/lines/pieces`, { sku, pieces });
    await admin()
      .put(`${PURCHASING}/order-prices/${id}/lines/${lineId}`)
      .send({ unitPriceMinor: 500 })
      .expect(204);
    return id;
  }
  const item = async (orderId: string) => ({
    ...{ sku, orderId },
    itemId: (
      await ctx.prisma.folieShopPurchaseOrderItem.findFirstOrThrow({ where: { line: { orderId } } })
    ).id,
  });
  return { seasonId, categoryId, lyon, sku, rate, order, item };
}

const place = (id: string, agent = admin()) => agent.post(`${ORDERS}/${id}/place`);
interface SeenRead {
  readonly categoryId: string | null;
  readonly overrunCents: number | null;
  readonly budgetCents: number | null;
  readonly engagedCents: number;
  readonly receivedCents: number;
  readonly orderCents: number;
  readonly uncounted: readonly { readonly currencyCode: string; readonly amountMinor: number }[];
}
/** Ce que l'écran montre maintenant, tel qu'il le renvoie avec l'accord. */
const seenOn = async (id: string) =>
  jsonBody<{ categories: readonly SeenRead[] }>(
    await admin().get(`${BUDGETS}/orders/${id}`).expect(200),
  ).categories.flatMap(({ categoryId, overrunCents, uncounted, ...counted }) =>
    categoryId === null
      ? []
      : [
          {
            ...{ categoryId, overrunCents, uncounted },
            budgetCents: counted.budgetCents ?? 0,
            countedCents: counted.engagedCents + counted.receivedCents + counted.orderCents,
          },
        ],
  );
const acceptSeen = (id: string, seen: readonly object[], agent = admin()) =>
  agent.post(`${BUDGETS}/orders/${id}/accept`).set(INTENT_KEY, freshIntent()).send({ seen });
const accept = async (id: string, status = 204, agent = admin()): Promise<void> => {
  await acceptSeen(id, await seenOn(id), agent).expect(status);
};
const orderBudget = async (id: string) =>
  jsonBody<object>(await admin().get(`${BUDGETS}/orders/${id}`).expect(200));

describe("Folie Shop — les saisons", () => {
  it("se déclarent une fois par code, se corrigent, s'archivent et reviennent", async () => {
    const id = await created(SEASONS, PE);
    const twice = await admin()
      .post(SEASONS)
      .set(INTENT_KEY, freshIntent())
      .send({ ...PE, code: "pe27" })
      .expect(409);
    expect(messageOf(twice)).toContain("PE27");
    await admin()
      .patch(`${SEASONS}/${id}`)
      .send({ ...PE, code: "PE27-B" })
      .expect(204);
    await admin().post(`${SEASONS}/${id}/archive`).expect(204);
    await admin().patch(`${SEASONS}/${id}`).send(PE).expect(409);
    const listed = async (status: string) =>
      jsonBody<readonly object[]>(await admin().get(`${SEASONS}?status=${status}`).expect(200));
    expect(await listed("active")).toEqual([]);
    expect(await listed("archived")).toMatchObject([{ id, code: "PE27-B", productCount: 0 }]);
    await admin().post(`${SEASONS}/${id}/restore`).expect(204);
    await expect(ctx.prisma.folieShopSeason.delete({ where: { id } })).rejects.toThrow(/archivez/u);
  });

  it("tiennent leur assortiment, et un produit peut être dans deux saisons", async () => {
    const [first, second] = [
      await created(SEASONS, PE),
      await created(SEASONS, { ...PE, code: "AH27" }),
    ];
    await skus(1);
    const product = await ctx.prisma.folieShopProduct.findFirstOrThrow();
    const line = { carryOver: true, targetPieces: 40, referenceProductIds: [] };
    for (const id of [first, second]) {
      await admin().put(`${SEASONS}/${id}/products/${product.id}`).send(line).expect(204);
    }
    await admin().put(`${SEASONS}/${first}/products/inconnu`).send(line).expect(400);
    await admin().post(`${SEASONS}/${second}/products/${product.id}/remove`).expect(204);
    await admin().post(`${SEASONS}/${second}/products/${product.id}/remove`).expect(404);
    const read = await admin().get(`${SEASONS}/${first}`).expect(200);
    expect(jsonBody<object>(read)).toMatchObject({
      products: [{ productId: product.id, ...line, productName: { fr: "Mug mug-0" } }],
    });
  });
});

describe("Folie Shop — les produits de référence", () => {
  it("un archivé sert de référence avec ses ventes d'il y a un an, et n'entre pas dans l'assortiment", async () => {
    const seasonId = await created(SEASONS, PE);
    const boutique = await shop();
    const [sku = ""] = await skus(2);
    const { productId: oldId } = await ctx.prisma.folieShopVariant.findUniqueOrThrow({
      where: { sku },
    });
    const { id: freshId } = await ctx.prisma.folieShopProduct.findFirstOrThrow({
      where: { id: { not: oldId } },
    });
    await stock(boutique, sku, 10);
    // Soixante jours dans la fenêtre de vente, un an plus tôt.
    const soldOn = addDays(TODAY, 90 - 365);
    await created(`${STOCK}/shop-sales`, {
      ...{ locationId: boutique.id, soldOn, supplement: false, lines: [{ sku, quantity: 7 }] },
    });
    for (const gesture of ["unpublish", "archive"]) {
      await admin().post(`/folie-shop/admin/products/${oldId}/${gesture}`).expect(204);
    }
    const put = (productId: string, referenceProductIds: readonly string[]) =>
      admin()
        .put(`${SEASONS}/${seasonId}/products/${productId}`)
        .send({ carryOver: false, targetPieces: null, referenceProductIds });
    expect(messageOf(await put(oldId, []).expect(409))).toContain("archivé");
    await put(freshId, [oldId]).expect(204);
    const plan = jsonBody<object>(
      await admin().get(`${SEASONS}/${seasonId}/sales-plan`).expect(200),
    );
    expect(plan).toMatchObject({
      products: [{ productId: freshId, referenceEstimate: { pieces: 7 } }],
    });
  });
});

describe("Folie Shop — le budget d'achat", () => {
  it("engage au taux de plan, reçoit au coût réel, et ne compte aucune pièce deux fois", async () => {
    const { seasonId, categoryId, lyon, rate, order, item } = await scene(100_000);
    const id = await order(100);
    expect(await budgetOf(seasonId)).toMatchObject([{ engagedCents: 0, remainingCents: 100_000 }]);
    await place(id).expect(409);
    await accept(id);
    await place(id).expect(204);
    expect(await budgetOf(seasonId)).toMatchObject([{ engagedCents: 0, missingRates: ["USD"] }]);
    await rate("1,25");
    expect(await budgetOf(seasonId)).toMatchObject([
      { categoryId, engagedCents: 40_000, receivedCents: 0, remainingCents: 60_000 },
    ]);
    await received(lyon.id, [[await item(id), 60]], { USD: "1" });
    // Soixante reçues à 5,00 € ; quarante attendues à 4,00 €.
    expect(await budgetOf(seasonId)).toMatchObject([
      { engagedCents: 16_000, receivedCents: 30_000, remainingCents: 54_000, missingRates: [] },
    ]);
    await admin().post(`${ORDERS}/${id}/close`).expect(204);
    expect(await budgetOf(seasonId)).toMatchObject([{ engagedCents: 0, receivedCents: 30_000 }]);
    await expectBooksBalanced();
  });

  it("une commande qui dépasse demande un accord, dit combien à qui a le droit, et en garde la trace", async () => {
    const { seasonId, categoryId, rate, order } = await scene(39_999);
    await rate("1.25");
    const id = await order(100);
    const refused = await place(id).expect(409);
    expect(messageOf(refused)).toContain("PE27");
    expect(messageOf(refused)).not.toMatch(/400|399|0,01/u);
    expect(await orderBudget(id)).toMatchObject({
      ...{ acceptanceNeeded: true, season: { id: seasonId }, acceptance: null },
      categories: [{ verdict: "exceeded", orderCents: 40_000, overrunCents: 1 }],
    });
    await place(id).send({ acceptBudgetOverrun: true }).expect(409);
    await accept(id);
    await accept(id);
    expect(await orderBudget(id)).toMatchObject({
      acceptanceNeeded: false,
      acceptance: { covers: true, categories: [{ categoryId, overrunCents: 1 }] },
    });
    await admin()
      .put(`${BUDGETS}/${seasonId}/categories/${categoryId}`)
      .send({ budgetCents: 39_998 })
      .expect(204);
    const outdated = await place(id).expect(409);
    expect(messageOf(outdated)).toContain("ne suffit plus");
    expect(messageOf(outdated)).not.toMatch(/400|399|0,02/u);
    expect(await orderBudget(id)).toMatchObject({
      ...{ acceptanceNeeded: true, acceptance: { covers: false } },
    });
    await accept(id);
    await place(id).expect(204);
    await place(id).expect(204);
    await accept(id, 409);
    expect(await orderBudget(id)).toMatchObject({ acceptance: { covers: null } });
    const given = await ctx.prisma.folieShopOrderBudgetAcceptance.findMany({
      include: { lines: true },
      orderBy: { acceptedAt: "asc" },
    });
    expect(given).toMatchObject([
      { orderId: id, lines: [{ categoryId, budgetCents: 39_999n, overrunCents: 1n }] },
      { orderId: id, lines: [{ budgetCents: 39_998n, orderCents: 40_000n, overrunCents: 2n }] },
    ]);
    const facts = await ctx.prisma.activityEvent.findMany({
      where: { type: "folie_shop_purchase_order.budget_overrun_accepted" },
    });
    expect(facts).toHaveLength(2);
    expect(JSON.stringify(facts.map(({ payload }) => payload))).not.toMatch(/Cents|39999/u);
    await expect(
      ctx.prisma.folieShopOrderBudgetAcceptanceLine.deleteMany({ where: { categoryId } }),
    ).rejects.toThrow(/ajout seulement/u);
  });

  /** Régression : l'accord figeait la situation de l'envoi, pire que celle que l'écran montrait. */
  it("n'accepte que ce qui a été lu : le budget a baissé entre-temps, il faut relire", async () => {
    const { seasonId, categoryId, rate, order } = await scene(39_999);
    await rate("1.25");
    const id = await order(100);
    const read = await seenOn(id);
    const budget = (budgetCents: number) =>
      admin()
        .put(`${BUDGETS}/${seasonId}/categories/${categoryId}`)
        .send({ budgetCents })
        .expect(204);
    await budget(39_998);
    const refused = messageOf(await acceptSeen(id, read).expect(409));
    expect(refused).toContain("Relisez");
    expect(refused).not.toMatch(/400|399|0,0|€/u);
    expect(await ctx.prisma.folieShopOrderBudgetAcceptance.count()).toBe(0);
    await acceptSeen(id, []).expect(409);
    await admin().post(`${BUDGETS}/orders/${id}/accept`).set(INTENT_KEY, freshIntent()).expect(400);
    await budget(40_000 - 1);
    await acceptSeen(id, read).expect(204);
    await place(id).expect(204);
  });

  it("deux commandes passées ensemble ne se croient pas toutes deux dans le budget", async () => {
    const { seasonId, categoryId, rate, order } = await scene(0);
    await rate("1.25");
    const other = await otherAdmin("acheteuse");
    // Plusieurs tours : une course perdue une fois ne prouve rien. À chaque tour, la place pour une.
    for (let round = 1; round <= RACE_ROUNDS; round += 1) {
      const [first, second] = [await order(100), await order(100)];
      await admin()
        .put(`${BUDGETS}/${seasonId}/categories/${categoryId}`)
        .send({ budgetCents: round * 40_000 })
        .expect(204);
      const both = await Promise.all([place(first), place(second, other)]);
      expect(statuses(both)).toEqual([204, 409]);
    }
    expect(await budgetOf(seasonId)).toMatchObject([{ remainingCents: 0 }]);
  });

  it("deux accords donnés avant la course ne couvrent pas les deux commandes", async () => {
    const { rate, order } = await scene(39_000);
    await rate("1.25");
    const [first, second] = [await order(100), await order(100)];
    await accept(first);
    await accept(second);
    const other = await otherAdmin("acheteuse");
    const both = await Promise.all([place(first), place(second, other)]);
    expect(statuses(both)).toEqual([204, 409]);
    const refused = both.find(({ status }) => status === 409);
    expect(refused === undefined ? "" : messageOf(refused)).toContain("ne suffit plus");
  });

  it("une commande prend sa saison en brouillon, et la garde une fois passée", async () => {
    const { seasonId, order } = await scene(0);
    const id = await order(1, false);
    await admin().put(`${ORDERS}/${id}/season`).send({ seasonId: "inconnue" }).expect(404);
    await admin().put(`${ORDERS}/${id}/season`).send({ seasonId }).expect(204);
    await place(id).expect(409);
    await admin().put(`${ORDERS}/${id}/season`).send({ seasonId: null }).expect(204);
    await place(id).expect(204);
    await admin().put(`${ORDERS}/${id}/season`).send({ seasonId }).expect(409);
    await expect(
      ctx.prisma.folieShopPurchaseOrder.update({ where: { id }, data: { seasonId } }),
    ).rejects.toThrow(/sa saison ne change plus/u);
  });

  it("ne se lit ni ne se pose avec le seul droit des achats", async () => {
    const { seasonId, categoryId, order } = await scene(0);
    const id = await order(1);
    const grants = [{ resource: "folie_shop_purchasing", action: "write" }];
    await admin()
      .post("/admin/staff-roles")
      .send({ key: "achats", label: "A", grants })
      .expect(201);
    const buyer = (await staffWithRole(ctx, "acheteuse", "achats")).agent;
    await buyer.get(`${BUDGETS}/${seasonId}`).expect(403);
    await buyer.get(`${BUDGETS}/orders/${id}`).expect(403);
    await accept(id, 403, buyer);
    await place(id, buyer).expect(409);
    await buyer
      .put(`${BUDGETS}/${seasonId}/categories/${categoryId}`)
      .send({ budgetCents: 1 })
      .expect(403);
    await buyer.put(`${BUDGETS}/${seasonId}/rates/USD`).send({ perEuro: "1" }).expect(403);
    await buyer.get(`${SEASONS}/${seasonId}`).expect(200);
  });
});
