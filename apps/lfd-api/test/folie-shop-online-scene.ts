/**
 * La scène des e2e de ce que le stock doit à la vente en ligne
 * (`folie-shop-online-sales`, `folie-shop-preorders`, `folie-shop-customer-returns`).
 * La boutique n'existe pas : la scène joue son rôle, par les portes que le
 * stock publie (`stock/channels/`) et rien d'autre.
 */
import {
  AvailableStockReader,
  OnlineSaleDesk,
  PreorderDesk,
  type OrderLineToReserve,
  type PickedPieces,
} from "../src/folie-shop/stock/channels/index.js";
import type { E2eContext } from "./e2e-harness.js";
import { STOCK, stockScene, type Place } from "./folie-shop-stock-scene.js";
import { freshIntent } from "./intent-key.js";

export const WEB_SOURCES = `${STOCK}/web-sources`;
export const RACE_ROUNDS = 6;

const CART_TTL_MS = 900_000;

/** La référence d'une ligne de commande, telle que la boutique la fabriquerait. */
export const lineRef = (): string => `line-${freshIntent()}`;
export const cartExpiry = (): Date => new Date(Date.now() + CART_TTL_MS);

/** Les issues d'une course, triées : l'une passe, l'autre non. */
export async function outcomes(
  ...gestures: readonly (() => Promise<unknown>)[]
): Promise<readonly string[]> {
  return (await Promise.allSettled(gestures.map((gesture) => gesture())))
    .map(({ status }) => status)
    .sort();
}

export function onlineScene(ctx: () => E2eContext) {
  const { admin } = stockScene(ctx);
  const desk = () => ctx().app.get(OnlineSaleDesk);

  /** Réserve une ligne à une source ; sa référence. */
  async function reserved(
    source: Place,
    sku: string,
    quantity: number,
    options: Partial<Pick<OrderLineToReserve, "orderLineRef" | "delivery">> & {
      readonly expiresAt?: Date | null;
    } = {},
  ): Promise<string> {
    const orderLineRef = options.orderLineRef ?? lineRef();
    const delivery = options.delivery ?? "shipping";
    await desk().reserve(
      [{ orderLineRef, sourceId: source.id, delivery, sku, quantity }],
      options.expiresAt ?? null,
    );
    return orderLineRef;
  }

  async function preordered(
    source: Place,
    sku: string,
    quantity: number,
    expiresAt: Date | null = null,
  ): Promise<string> {
    const orderLineRef = lineRef();
    await ctx()
      .app.get(PreorderDesk)
      .place({ orderLineRef, sourceId: source.id, sku, quantity }, expiresAt);
    return orderLineRef;
  }

  const openShop = (shop: Place, settings: object = {}) =>
    admin()
      .put(`${WEB_SOURCES}/${shop.id}`)
      .send({ pickup: true, shipping: true, priority: 1, safetyStock: 2, ...settings });

  /** Ce que chaque source offre d'un SKU, par nom de source. */
  async function offered(sku: string) {
    const found = (await ctx().app.get(AvailableStockReader).availableOf([sku])).get(sku) ?? [];
    return Object.fromEntries(
      found.map(({ source, available, preorderable }) => [
        source.name,
        preorderable === null ? available : { available, preorderable },
      ]),
    );
  }

  /** Où une ligne tient des pièces, en service. */
  const heldBy = async (orderLineRef: string) =>
    (
      await ctx().prisma.folieShopStockReservation.findMany({
        where: { holderType: "order_line", holderId: orderLineRef, state: "live" },
        orderBy: { itemRef: "asc" },
      })
    ).map(({ locationId, itemRef, quantity }) => ({ locationId, sku: itemRef, quantity }));

  const movementsOf = (sourceType: string, sourceId: string) =>
    ctx().prisma.folieShopStockMovement.findMany({
      where: { sourceType, sourceId },
      orderBy: [{ itemRef: "asc" }, { id: "asc" }],
      select: {
        ...{ itemRef: true, locationId: true, binId: true },
        ...{ reason: true, delta: true, valueMillicents: true },
      },
    });

  const notices = (kind: string) =>
    ctx().prisma.staffNotification.findMany({ where: { kind }, orderBy: { id: "asc" } });

  /** Les faits écrits dans la boîte d'envoi. */
  const announced = (type: string) =>
    ctx().prisma.outboxMessage.findMany({ where: { type }, orderBy: { id: "asc" } });

  return {
    ...{ desk, reserved, preordered, openShop, offered, heldBy, movementsOf },
    ...{ notices, announced },
    release: (...refs: readonly string[]) => desk().release(refs),
    sell: (ref: string, picked?: readonly PickedPieces[]) => desk().sell(ref, picked),
  };
}
