/**
 * La scène des e2e des constats du stock de la Folie Shop
 * (`folie-shop-stock-counts`, `folie-shop-shop-sales`) : des emplacements, des
 * pièces et des transferts, posés par les vraies routes et par la porte
 * unique du registre, et la confrontation du registre à la fin de chaque
 * scène.
 */
import { addDays, instantToLocal } from "@lfd/contracts";
import { CommandBus } from "@nestjs/cqrs";

import { PostStockMovementsCommand } from "../src/folie-shop/stock/ledger/application/post-stock-movements.js";
import { PlaceStockReservationsCommand } from "../src/folie-shop/stock/reservation/application/place-stock-reservations.js";
import { staffWithRole } from "./delivery-driver-scene.js";
import { E2E_STAFF_SUB, jsonBody, type E2eContext } from "./e2e-harness.js";
import { INTENT_KEY, freshIntent } from "./intent-key.js";

export const STOCK = "/folie-shop/admin/stock";
export const STOCK_VALUE = "/folie-shop/admin/stock-value";
export const LOCATIONS = `${STOCK}/locations`;
export const COUNTS = `${STOCK}/counts`;
export const TRANSFERS = `${STOCK}/transfers`;

const IN_A_WEEK = addDays(instantToLocal(new Date()).day, 7);
const CART_TTL_MS = 900_000;

export interface Place {
  readonly id: string;
  readonly bin: string;
}

export interface CountRead {
  readonly reference: string;
  readonly status: string;
  readonly releasedHolders: readonly string[];
  readonly lines: readonly {
    readonly binId: string;
    readonly sku: string;
    readonly expected: number;
    readonly counted: number | null;
    readonly gap: number | null;
    readonly toRecount: boolean;
    readonly recountReason: string | null;
  }[];
}

export type Agent = ReturnType<E2eContext["asSub"]>;

/** Les gestes de la scène, sur le contexte que `ctx()` rend au moment de l'appel. */
export function stockScene(ctx: () => E2eContext) {
  const admin = (): Agent => ctx().asSub(E2E_STAFF_SUB);

  async function created(path: string, body: object, agent: Agent = admin()): Promise<string> {
    const response = await agent.post(path).set(INTENT_KEY, freshIntent()).send(body).expect(201);
    return jsonBody<{ id: string }>(response).id;
  }

  async function opened(path: string, body: object): Promise<Place> {
    const id = await created(path, body);
    const view = jsonBody<{ bins: readonly { id: string }[] }>(
      await admin().get(`${LOCATIONS}/${id}`).expect(200),
    );
    return { id, bin: view.bins[0]?.id ?? "" };
  }

  const warehouse = () => opened(LOCATIONS, { kind: "warehouse", name: "Entrepôt de Lyon" });
  const shop = (name = "Boutique Bellecour") => opened(LOCATIONS, { kind: "shop", name });
  const transit = () => opened(`${LOCATIONS}/transit`, { name: "Transit" });
  const online = async (host: Place): Promise<Place> => ({
    id: await created(`${LOCATIONS}/online`, { name: "En ligne", hostId: host.id }),
    bin: host.bin,
  });
  const addBin = (locationId: string, code: string) =>
    created(`${LOCATIONS}/${locationId}/bins`, { code });

  /** Des pièces entrées à une adresse, pour une valeur qui ne tombe pas juste. */
  async function stock(
    place: Place,
    sku: string,
    quantity: number,
    valueMillicents = BigInt(quantity) * 1_000n + 1n,
  ): Promise<void> {
    await ctx()
      .app.get(CommandBus)
      .execute<PostStockMovementsCommand, void>(
        new PostStockMovementsCommand({ type: "e2e", id: freshIntent() }, [
          {
            kind: "entry",
            reason: "receipt",
            itemRef: sku,
            unit: "piece",
            quantity,
            valueMillicents,
            place: { locationId: place.id, binId: place.bin },
          },
        ]),
      );
  }

  /** Un panier qui promet des pièces ; son identifiant. */
  async function reserve(locationId: string, sku: string, quantity: number): Promise<string> {
    const id = freshIntent();
    await ctx()
      .app.get(CommandBus)
      .execute<PlaceStockReservationsCommand, void>(
        new PlaceStockReservationsCommand(
          { type: "cart", id },
          [{ locationId, itemRef: sku, quantity }],
          new Date(Date.now() + CART_TTL_MS),
          "web",
        ),
      );
    return id;
  }

  /** Un transfert préparé ; `picked` : ses pièces sont déjà dans le carton. */
  async function prepared(
    from: Place,
    to: Place,
    lines: Readonly<Record<string, number>>,
    picked: boolean,
  ): Promise<string> {
    const id = await created(TRANSFERS, {
      originLocationId: from.id,
      destinationLocationId: to.id,
      expectedArrivalOn: IN_A_WEEK,
      lines: Object.entries(lines).map(([sku, quantity]) => ({ sku, quantity })),
    });
    await admin().post(`${TRANSFERS}/${id}/prepare`).expect(204);
    if (picked) {
      const list = jsonBody<{
        stops: readonly { binId: string; sku: string; picked: number; toPick: number }[];
      }>(await admin().get(`${TRANSFERS}/${id}/picking-list`).expect(200));
      const picks = list.stops.map((stop) => ({
        binId: stop.binId,
        sku: stop.sku,
        quantity: stop.picked + stop.toPick,
      }));
      await admin().put(`${TRANSFERS}/${id}/picks`).send({ picks }).expect(204);
    }
    return id;
  }

  const ship = (id: string) => admin().post(`${TRANSFERS}/${id}/ship`).expect(204);

  const transferStatus = async (id: string): Promise<string> =>
    jsonBody<{ status: string }>(await admin().get(`${TRANSFERS}/${id}`).expect(200)).status;

  const openCount = (locationId: string, scope: object = { kind: "all" }, agent?: Agent) =>
    created(COUNTS, { locationId, scope }, agent);

  const counted = (id: string, binId: string, sku: string, pieces: number, agent = admin()) =>
    agent
      .post(`${COUNTS}/${id}/counted`)
      .send({ entryId: freshIntent(), binId, sku, counted: pieces });

  const finish = (id: string, body: object = {}, agent = admin()) =>
    agent.post(`${COUNTS}/${id}/finish`).send(body);

  const readCount = async (id: string): Promise<CountRead> =>
    jsonBody<CountRead>(await admin().get(`${COUNTS}/${id}`).expect(200));

  const threshold = (amountCents: number) =>
    admin().put(`${STOCK_VALUE}/approvals/threshold`).send({ amountCents }).expect(204);

  /** Une personne de plus, avec le rôle d'administration : d'autres yeux. */
  const otherAdmin = async (sub: string): Promise<Agent> =>
    (await staffWithRole(ctx(), sub, "admin", "admin")).agent;

  /** Le physique et le réservé d'un SKU à un emplacement. */
  async function held(locationId: string, sku: string) {
    const row = await ctx().prisma.folieShopStockAllocation.findFirst({
      where: { locationId, itemRef: sku },
      select: { onHand: true, reserved: true },
    });
    return row ?? { onHand: 0, reserved: 0 };
  }

  /** Registre, soldes et valeur s'accordent, et le réservé est la somme des vivantes ; rend la valeur. */
  async function expectBooksBalanced(): Promise<bigint> {
    const value = await admin().get(`${STOCK_VALUE}/checks`).expect(200);
    expect(jsonBody<readonly unknown[]>(value)).toEqual([]);
    const pieces = await admin().get(`${STOCK}/checks/balances`).expect(200);
    expect(jsonBody<object>(pieces)).toEqual({
      levels: [],
      allocations: [],
      allocationsAgainstLevels: [],
    });
    const { prisma } = ctx();
    const live = await prisma.folieShopStockReservation.aggregate({
      where: { state: "live" },
      _sum: { quantity: true },
    });
    const promised = await prisma.folieShopStockAllocation.aggregate({ _sum: { reserved: true } });
    expect(promised._sum.reserved ?? 0).toBe(live._sum.quantity ?? 0);
    const values = await prisma.folieShopStockValue.findMany();
    return values.reduce((sum, row) => sum + row.valueMillicents, 0n);
  }

  return {
    ...{ admin, created, warehouse, shop, transit, online, addBin, stock, reserve, prepared },
    ...{ ship, transferStatus, openCount, counted, finish, readCount, threshold, otherAdmin },
    ...{ held, expectBooksBalanced },
  };
}

export const statuses = (responses: readonly { readonly status: number }[]) =>
  responses.map((response) => response.status).sort();

export const messageOf = (response: Parameters<typeof jsonBody>[0]): string =>
  jsonBody<{ message: string }>(response).message;
