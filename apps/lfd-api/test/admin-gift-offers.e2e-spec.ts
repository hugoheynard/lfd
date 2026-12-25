/**
 * E2E des **offres cadeau** : ce que l'équipe crée et suit sous
 * `lfc_order_gifts`, et ce que la boutique en lit
 * (`documentation/promotions/plan-cadeaux-de-commande.md`, § 2 bis, C2, C4 bis, C10).
 */
import type { GiftOfferView } from "@lfd/backoffice-contracts";
import type { ShopGiftsView } from "@lfd/shop-contracts";

import { AdminTokenVerifier } from "../src/platform/auth/admin-token.verifier.js";
import { cardProvidersOverride } from "./card-payments.js";
import {
  bootstrapE2e,
  daysAgo,
  E2E_STAFF_ID,
  E2E_STAFF_SUB,
  jsonBody,
  serviceDay,
  type E2eContext,
} from "./e2e-harness.js";
import { freshIntent, INTENT_KEY } from "./intent-key.js";
import { OPERATIONS, staffWith, stubAdminVerifier } from "./operations-at-commerce-scene.js";
import {
  accountCustomer,
  CIDER,
  createOffer,
  customer,
  GALETTE,
  GIFT_OFFERS,
  giftDecor,
  mask,
  offerBody,
  offerView,
  OPERATION,
  order,
  OTHER,
  staffOnly,
} from "./order-gifts-scene.js";

let ctx: E2eContext;

beforeAll(async () => {
  ctx = await bootstrapE2e({
    overrides: [
      { token: AdminTokenVerifier, value: stubAdminVerifier },
      cardProvidersOverride("pi_gift_offer"),
    ],
  });
});

afterAll(async () => {
  await ctx.close();
});

beforeEach(async () => {
  await ctx.reset();
  await giftDecor(ctx);
});

const staff = () => ctx.asSub(E2E_STAFF_SUB);

async function facts(): Promise<readonly string[]> {
  const rows = await ctx.prisma.activityEvent.findMany({
    where: { type: { startsWith: "order_gift_offer." } },
    orderBy: [{ occurredAt: "asc" }, { id: "asc" }],
    select: { type: true },
  });
  return rows.map((row) => row.type.replace("order_gift_offer.", ""));
}

describe("le droit `lfc_order_gifts` (C10)", () => {
  it("sans lui, rien ; en lecture, lire seulement ; en écriture, créer", async () => {
    const id = await createOffer(ctx);
    // `lfc_operations` ne l'ouvre pas : un droit à lui.
    const other = await staffWith(ctx, "sans-cadeaux", [
      { resource: "lfc_operations", action: "write" },
    ]);
    const reader = await staffWith(ctx, "lecteur-cadeaux", [
      { resource: "lfc_order_gifts", action: "read" },
    ]);
    const writer = await staffWith(ctx, "gestion-cadeaux", [
      { resource: "lfc_order_gifts", action: "write" },
    ]);
    const create = (sub: string) =>
      ctx.asSub(sub).post(GIFT_OFFERS).set(INTENT_KEY, freshIntent()).send(offerBody());

    await ctx.asSub(other).get(GIFT_OFFERS).expect(403);
    await create(other).expect(403);
    await ctx.asSub(reader).get(`${GIFT_OFFERS}/${id}`).expect(200);
    await create(reader).expect(403);
    await ctx.asSub(reader).put(`${GIFT_OFFERS}/${id}/archive`).expect(403);
    await create(writer).expect(201);
    await ctx.http().get(GIFT_OFFERS).expect(401);
  });
});

describe("la vie d'une offre", () => {
  it("un double envoi n'en crée qu'une", async () => {
    const intent = freshIntent();
    const body = offerBody();
    const send = () => staff().post(GIFT_OFFERS).set(INTENT_KEY, intent).send(body);

    const first = await send().expect(201);
    const second = await send().expect(201);

    expect(second.body).toEqual(first.body);
    expect(await ctx.prisma.orderGiftOffer.count()).toBe(1);
  });

  it("créée, modifiée, suspendue, reprise, archivée : l'état se lit, chaque geste au journal", async () => {
    const id = await createOffer(ctx);
    expect(await offerView(ctx, id)).toMatchObject({
      state: "open",
      createdBy: E2E_STAFF_ID,
      itemSku: CIDER,
      itemName: expect.any(String) as string,
      tally: {
        engagedOrders: 0,
        paidOrders: 0,
        remainingOrders: 500,
        engagedGifts: 0,
        remainingGifts: null,
      },
    });

    await staff()
      .put(`${GIFT_OFFERS}/${id}`)
      .send(offerBody({ orderLimit: 400, maxGifts: 900 }))
      .expect(204);
    await staff().put(`${GIFT_OFFERS}/${id}/pause`).expect(204);
    expect(await offerView(ctx, id)).toMatchObject({
      state: "paused",
      orderLimit: 400,
      tally: { remainingOrders: 400, remainingGifts: 900 },
    });
    await staff().put(`${GIFT_OFFERS}/${id}/pause`).expect(409);
    await staff().put(`${GIFT_OFFERS}/${id}/resume`).expect(204);
    await staff().put(`${GIFT_OFFERS}/${id}/archive`).expect(204);
    await staff().put(`${GIFT_OFFERS}/${id}/resume`).expect(409);

    const listed = jsonBody<readonly GiftOfferView[]>(await staff().get(GIFT_OFFERS).expect(200));
    expect(listed).toMatchObject([{ id, state: "archived" }]);
    expect(await facts()).toEqual(["created", "edited", "paused", "resumed", "archived"]);
    await staff().get(`${GIFT_OFFERS}/inconnue`).expect(404);
  });

  it("ni le seuil ni le maximum ne descendent sous l'engagé ; l'article et la règle se figent", async () => {
    const id = await createOffer(ctx, { orderLimit: 5 });
    await order(ctx, (await customer(ctx)).id);
    await order(ctx, (await customer(ctx)).id);
    const edit = (over: Parameters<typeof offerBody>[0]) =>
      staff().put(`${GIFT_OFFERS}/${id}`).send(offerBody(over));

    for (const [over, code] of [
      [{ orderLimit: 1 }, "order_gifts.order_limit_below_engaged"],
      [{ orderLimit: 5, maxGifts: 5 }, "order_gifts.max_gifts_below_engaged"],
      [{ orderLimit: 5, rule: "per_order" }, "order_gifts.offer_engaged"],
      [{ orderLimit: 5, itemSku: OTHER }, "order_gifts.offer_engaged"],
    ] as const) {
      expect((await edit(over).expect(409)).body).toMatchObject({ code });
    }
    await edit({ orderLimit: 2, maxGifts: 6 }).expect(204);

    expect(await offerView(ctx, id)).toMatchObject({
      state: "exhausted",
      tally: { engagedOrders: 2, engagedGifts: 6, remainingOrders: 0, remainingGifts: 0 },
    });
  });

  it("refuse un article vendu en ligne à la clientèle de l'offre, à l'ouverture comme à la reprise", async () => {
    const create = (over: Parameters<typeof offerBody>[0]) =>
      staff().post(GIFT_OFFERS).set(INTENT_KEY, freshIntent()).send(offerBody(over));

    for (const audience of ["pro", "both"] as const) {
      expect((await create({ audience }).expect(409)).body).toMatchObject({
        code: "order_gifts.article_sold_online",
      });
    }
    const id = await createOffer(ctx);
    await staff().put(`${GIFT_OFFERS}/${id}/pause`).expect(204);
    await mask(ctx, "public", false);
    await staff().put(`${GIFT_OFFERS}/${id}/resume`).expect(409);
  });

  it("accepte un article « Équipe seulement », et le donne aux deux clientèles", async () => {
    await staffOnly(ctx);

    const id = await createOffer(ctx, { audience: "both" });
    const pro = await accountCustomer(ctx);
    await order(ctx, pro.id, { companyId: pro.companyId, settlement: "account" });
    await order(ctx, (await customer(ctx)).id);

    expect((await offerView(ctx, id)).tally).toMatchObject({ engagedOrders: 2, engagedGifts: 6 });
  });

  it("refuse un article ou une opération inconnus et une fin avant le début ; la base tient les siennes", async () => {
    const create = (over: Parameters<typeof offerBody>[0]) =>
      staff().post(GIFT_OFFERS).set(INTENT_KEY, freshIntent()).send(offerBody(over));

    for (const [over, code] of [
      [{ operationKey: "galete" }, "order_gifts.operation_unknown"],
      [{ itemSku: "CIDRE-INCONNU" }, "order_gifts.article_unknown"],
      [{ itemSku: GALETTE }, "order_gifts.article_in_operation"],
      [{ endsAt: daysAgo(3) }, "order_gifts.window_invalid"],
    ] as const) {
      expect((await create(over).expect(400)).body).toMatchObject({ code });
    }

    const id = await createOffer(ctx);
    const write = (data: Parameters<typeof ctx.prisma.orderGiftOffer.update>[0]["data"]) =>
      ctx.prisma.orderGiftOffer.update({ where: { id }, data });
    await expect(write({ orderLimit: 0 })).rejects.toThrow("order_gift_offers_order_limit_check");
    await expect(write({ maxGifts: 0 })).rejects.toThrow("order_gift_offers_max_gifts_check");
    await expect(write({ rule: "per_kilo" })).rejects.toThrow("order_gift_offers_rule_check");
    await expect(write({ audience: "vip" })).rejects.toThrow("order_gift_offers_audience_check");
    await expect(write({ endsAt: daysAgo(3) })).rejects.toThrow(
      "order_gift_offers_ends_after_start",
    );
  });
});

describe("ce que la boutique en lit", () => {
  const anonymous = async () =>
    jsonBody<ShopGiftsView>(await ctx.http().get("/shop/gifts").expect(200));

  it("le public lit les siennes : l'article offert, ceux qui y donnent droit, rien du restant", async () => {
    await staffOnly(ctx);
    const id = await createOffer(ctx, { orderLimit: 1 });
    await createOffer(ctx, { audience: "pro" });

    const [gift, ...others] = await anonymous();
    expect(others).toEqual([]);
    expect(gift).toEqual({
      offerId: id,
      item: {
        sku: CIDER,
        name: expect.objectContaining({ fr: expect.any(String) as string }) as object,
        image: gift?.item.image,
      },
      rule: "per_item",
      orderLimit: 1,
      skus: [GALETTE],
    });

    await order(ctx, (await customer(ctx)).id);
    expect(await anonymous()).toEqual([]);
  });

  it("une opération pas encore annoncée, ou masquée, ne laisse rien voir", async () => {
    await createOffer(ctx);
    const schedule = (announceFrom: string) =>
      staff()
        .put(`${OPERATIONS}/${OPERATION}/schedule`)
        .send({
          announceFrom,
          orderFrom: null,
          orderUntil: null,
          pickupFrom: serviceDay(3),
          pickupUntil: null,
        })
        .expect(200);

    await schedule(daysAgo(-2));
    expect(await anonymous()).toEqual([]);
    await schedule(daysAgo(2));
    expect(await anonymous()).toHaveLength(1);
    await staff().put(`${OPERATIONS}/${OPERATION}/visibility`).send({ hidden: true }).expect(200);
    expect(await anonymous()).toEqual([]);
  });

  it("`mine` suit la société agissante, et demande une connexion", async () => {
    await staffOnly(ctx);
    const pub = await createOffer(ctx);
    const pro = await createOffer(ctx, { audience: "pro" });
    const particular = await customer(ctx);
    const buyer = await accountCustomer(ctx);
    const mine = async (sub: string) =>
      jsonBody<ShopGiftsView>(await ctx.asSub(sub).get("/shop/gifts/mine").expect(200)).map(
        (gift) => gift.offerId,
      );

    expect(await mine(particular.sub)).toEqual([pub]);
    expect(await mine(buyer.sub)).toEqual([pro]);
    await ctx.http().get("/shop/gifts/mine").expect(401);
  });
});
