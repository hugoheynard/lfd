/**
 * E2E des **transferts du stock de la Folie Shop**, de l'allocation, du
 * rangement et des lectures (`documentation/folie-shop/plan-stock.md`, § 5.1,
 * § 5.2, § 5.5, § 5.7, § 6, lot S6).
 *
 * Ce que ces e2e éprouvent et qu'aucun test unitaire ne peut prouver : deux
 * gestes lancés ensemble sur le même transfert n'ont qu'un gagnant, et
 * l'autre reçoit un refus, jamais une 500 ; deux préparations, ou une
 * préparation et un panier, ne promettent pas la même pièce ; un transfert ne
 * change pas la valeur du stock, et une perte la baisse d'autant que le
 * registre le dit ; la base fige ce qui est terminé.
 *
 * Chaque scène finit par confronter le registre aux soldes et à la valeur.
 */
import { addDays, instantToLocal } from "@lfd/contracts";
import { CommandBus } from "@nestjs/cqrs";

import { PostStockMovementsCommand } from "../src/folie-shop/stock/ledger/application/post-stock-movements.js";
import { PlaceStockReservationsCommand } from "../src/folie-shop/stock/reservation/application/place-stock-reservations.js";
import type { Instant } from "../src/platform/context/request-context.js";
import { MediaStore } from "../src/platform/storage/media-store.js";
import { Clock } from "../src/platform/time/clock.js";
import { SystemClock } from "../src/platform/time/system-clock.js";
import { staffWithRole } from "./delivery-driver-scene.js";
import { ADMIN_VERIFIER_OVERRIDE } from "./delivery-rounds-scene.js";
import { bootstrapE2e, jsonBody, type E2eContext } from "./e2e-harness.js";
import { shelfScene } from "./folie-shop-shelf-scene.js";
import { InMemoryMediaStore } from "./in-memory-media-store.js";
import { INTENT_KEY, freshIntent } from "./intent-key.js";

const STOCK = "/folie-shop/admin/stock";
const LOCATIONS = `${STOCK}/locations`;
const TRANSFERS = `${STOCK}/transfers`;
const DAY_MS = 86_400_000;
const MINUTE_MS = 60_000;
const IN_A_WEEK = addDays(instantToLocal(new Date()).day, 7);

/** L'horloge du serveur, qu'un test avance pour un retard ou une échéance. */
class ShiftableClock extends SystemClock {
  shiftMs = 0;

  override now(): Instant {
    return new Date(super.now().getTime() + this.shiftMs);
  }
}

interface Place {
  readonly id: string;
  readonly bin: string;
}
interface TransferRead {
  readonly reference: string;
  readonly status: string;
  readonly late: boolean;
  readonly lines: readonly object[];
  readonly setAside: readonly object[];
}
interface PickingRead {
  readonly stops: readonly {
    readonly binId: string;
    readonly binCode: string;
    readonly sku: string;
    readonly picked: number;
    readonly toPick: number;
  }[];
  readonly missing: readonly object[];
}
interface Holding {
  readonly sku: string;
  readonly locationId: string;
  readonly onHand: number;
  readonly reserved: number;
  readonly available: number;
  readonly bins?: readonly object[];
}

const clock = new ShiftableClock();
let ctx: E2eContext;

beforeAll(async () => {
  ctx = await bootstrapE2e({
    overrides: [
      ADMIN_VERIFIER_OVERRIDE,
      { token: Clock, value: clock },
      { token: MediaStore, value: new InMemoryMediaStore() },
    ],
  });
});

afterAll(async () => {
  await ctx.close();
});

beforeEach(async () => {
  await ctx.reset();
  clock.shiftMs = 0;
});

const { admin, category, onlineMug } = shelfScene(() => ctx);

async function created(path: string, body: object): Promise<string> {
  const response = await admin().post(path).set(INTENT_KEY, freshIntent()).send(body).expect(201);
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
const shop = () => opened(LOCATIONS, { kind: "shop", name: "Boutique Bellecour" });
const transit = () => opened(`${LOCATIONS}/transit`, { name: "Transit" });
const online = (hostId: string) => created(`${LOCATIONS}/online`, { name: "En ligne", hostId });
const addBin = (locationId: string, code: string) =>
  created(`${LOCATIONS}/${locationId}/bins`, { code });

/** Des pièces entrées à une adresse, pour une valeur qui ne tombe pas juste. */
async function stock(
  place: Place,
  sku: string,
  quantity: number,
  valueMillicents = BigInt(quantity) * 1_000n + 1n,
): Promise<void> {
  await ctx.app.get(CommandBus).execute<PostStockMovementsCommand, void>(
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

const reserve = (locationId: string, sku: string, quantity: number, ttlMs: number) =>
  ctx.app
    .get(CommandBus)
    .execute<PlaceStockReservationsCommand, void>(
      new PlaceStockReservationsCommand(
        { type: "cart", id: freshIntent() },
        [{ locationId, itemRef: sku, quantity }],
        new Date(clock.now().getTime() + ttlMs),
        "web",
      ),
    );

const draft = (from: Place, to: { readonly id: string }, lines: Readonly<Record<string, number>>) =>
  created(TRANSFERS, {
    originLocationId: from.id,
    destinationLocationId: to.id,
    expectedArrivalOn: IN_A_WEEK,
    lines: Object.entries(lines).map(([sku, quantity]) => ({ sku, quantity })),
  });

const step = (id: string, gesture: string, body: object = {}) =>
  admin().post(`${TRANSFERS}/${id}/${gesture}`).send(body);

async function read(id: string): Promise<TransferRead> {
  return jsonBody<TransferRead>(await admin().get(`${TRANSFERS}/${id}`).expect(200));
}

async function pickingList(id: string): Promise<PickingRead> {
  return jsonBody<PickingRead>(await admin().get(`${TRANSFERS}/${id}/picking-list`).expect(200));
}

/** Valide la liste de préparation proposée, comme l'écran la renvoie. */
async function pickAsProposed(id: string): Promise<void> {
  const { stops } = await pickingList(id);
  const picks = stops.map(({ binId, sku, picked, toPick }) => ({
    binId,
    sku,
    quantity: picked + toPick,
  }));
  await admin().put(`${TRANSFERS}/${id}/picks`).send({ picks }).expect(204);
}

async function shipped(
  from: Place,
  to: { readonly id: string },
  lines: Readonly<Record<string, number>>,
): Promise<string> {
  const id = await draft(from, to, lines);
  await step(id, "prepare").expect(204);
  await pickAsProposed(id);
  await step(id, "ship").expect(204);
  return id;
}

async function onHand(sku: string): Promise<ReadonlyMap<string, Holding>> {
  const rows = jsonBody<readonly Holding[]>(
    await admin().get(`${STOCK}/on-hand`).query({ sku }).expect(200),
  );
  return new Map(rows.map((row) => [row.locationId, row]));
}

const statuses = (responses: readonly { readonly status: number }[]) =>
  responses.map((response) => response.status).sort();

/** Registre, soldes et valeur s'accordent, et le réservé est la somme des vivantes ; rend la valeur. */
async function expectBooksBalanced(): Promise<bigint> {
  const value = await admin().get("/folie-shop/admin/stock-value/checks").expect(200);
  expect(jsonBody<readonly unknown[]>(value)).toEqual([]);
  const pieces = await admin().get(`${STOCK}/checks/balances`).expect(200);
  expect(jsonBody<object>(pieces)).toEqual({
    levels: [],
    allocations: [],
    allocationsAgainstLevels: [],
  });
  const live = await ctx.prisma.folieShopStockReservation.aggregate({
    where: { state: "live" },
    _sum: { quantity: true },
  });
  const held = await ctx.prisma.folieShopStockAllocation.aggregate({ _sum: { reserved: true } });
  expect(held._sum.reserved ?? 0).toBe(live._sum.quantity ?? 0);
  const values = await ctx.prisma.folieShopStockValue.findMany();
  return values.reduce((sum, row) => sum + row.valueMillicents, 0n);
}

describe("Folie Shop — un transfert, du brouillon à l'arrivée", () => {
  it("part de plusieurs adresses, se compte au scan, et le manquant sort comme perte", async () => {
    const [lyon, bellecour] = [await warehouse(), await shop()];
    await transit();
    const aisle = await addBin(lyon.id, "A-1");
    const categoryId = await category("mugs");
    const skuOf = async (slug: string) =>
      (await onlineMug(categoryId, slug, 1000)).variants[0]?.sku ?? "";
    const [mug, cup] = [await skuOf("mug-a"), await skuOf("mug-b")];
    await stock({ id: lyon.id, bin: aisle }, mug, 3);
    await stock(lyon, mug, 7);
    await stock(lyon, cup, 4);
    const before = await expectBooksBalanced();

    const id = await draft(lyon, bellecour, { [mug]: 5, [cup]: 2 });
    expect((await read(id)).reference).toMatch(/^TR-\d{4}-0001$/);
    await step(id, "prepare").expect(204);
    expect((await onHand(mug)).get(lyon.id)).toMatchObject({
      onHand: 10,
      reserved: 5,
      available: 5,
    });

    const list = await pickingList(id);
    expect(list.missing).toEqual([]);
    expect(list.stops.map((stop) => [stop.binCode, stop.sku, stop.toPick])).toEqual([
      ["A-1", mug, 3],
      ...[
        ["GENERAL", mug, 2],
        ["GENERAL", cup, 2],
      ].sort((a, b) => (String(a[1]) < String(b[1]) ? -1 : 1)),
    ]);
    const unpicked = await step(id, "ship").expect(409);
    expect(jsonBody<{ code: string }>(unpicked).code).toBe(
      "folie_shop.stock_transfer.nothing_picked",
    );
    const scans = [
      ...["a", "b", "c"].map((scanId) => ({ scanId, code: mug, binId: aisle })),
      { scanId: "d", code: mug, binId: lyon.bin },
      { scanId: "e", code: "INCONNU", binId: lyon.bin },
    ];
    const sent = await Promise.all([
      step(id, "pick-scans", { scans }),
      step(id, "pick-scans", { scans: scans.slice(1) }),
    ]);
    expect(statuses(sent)).toEqual([204, 204]);
    await admin()
      .put(`${TRANSFERS}/${id}/picks`)
      .send({ picks: [{ binId: lyon.bin, sku: cup, quantity: 2 }] })
      .expect(204);
    const held = await step(id, "ship").expect(409);
    expect(jsonBody<{ message: string }>(held).message).toContain("INCONNU");
    await admin().post(`${TRANSFERS}/${id}/scans/e/dismiss?phase=picking`).expect(204);
    const short = await step(id, "ship").expect(409);
    expect(jsonBody<{ message: string }>(short).message).toContain(
      `demande 5 « ${mug} », et 4 sont prélevées`,
    );
    await pickAsProposed(id);
    await step(id, "ship").expect(204);

    expect(await expectBooksBalanced()).toBe(before);
    const legs = await ctx.prisma.folieShopStockMovement.findMany({
      where: { sourceType: "transfer", sourceId: id },
    });
    expect(legs).toHaveLength(6);
    expect(new Set(legs.map((leg) => leg.reason))).toEqual(new Set(["transfer_out"]));
    const incoming = await admin().get(`${STOCK}/incoming`).query({ sku: mug }).expect(200);
    expect(jsonBody<readonly object[]>(incoming)).toMatchObject([
      { locationId: bellecour.id, pieces: 5, expectedOn: IN_A_WEEK, source: { kind: "transfer" } },
    ]);

    const uncounted = await step(id, "receive").expect(409);
    expect(jsonBody<{ code: string }>(uncounted).code).toBe(
      "folie_shop.stock_transfer.nothing_arrived",
    );
    await admin().put(`${TRANSFERS}/${id}/counts/${cup}`).send({ counted: 3 }).expect(204);
    const over = await step(id, "receive").expect(409);
    expect(jsonBody<{ message: string }>(over).message).toContain(
      `a expédié 2 « ${cup} », et 3 sont comptées`,
    );
    await admin().put(`${TRANSFERS}/${id}/counts/${cup}`).send({ counted: 2 }).expect(204);
    const arrivals = ["a", "b", "c", "d"].map((scanId) => ({ scanId, code: mug }));
    const resent = await Promise.all([
      step(id, "arrival-scans", { scans: arrivals }),
      step(id, "arrival-scans", { scans: arrivals }),
    ]);
    expect(statuses(resent)).toEqual([204, 204]);
    await step(id, "receive").expect(204);

    expect(await read(id)).toMatchObject({
      status: "received",
      lines: [
        { sku: mug, quantity: 5, received: 4, lost: 1, lossReason: "lost_in_transit" },
        { sku: cup, quantity: 2, received: 2, lost: 0, lossReason: null },
      ],
    });
    const lost = await ctx.prisma.folieShopStockMovement.findMany({
      where: { reason: "write_off" },
    });
    expect(lost.map((row) => [row.itemRef, row.delta, row.sourceId])).toEqual([[mug, -1, id]]);
    expect(await expectBooksBalanced()).toBe(before + (lost[0]?.valueMillicents ?? 0n));
    const item = await admin().get(`${STOCK}/items/${mug}`).expect(200);
    expect(jsonBody<object>(item)).toMatchObject({
      locations: [
        { locationId: bellecour.id, onHand: 4, bins: [{ binCode: "GENERAL", quantity: 4 }] },
        { locationId: lyon.id, onHand: 5, reserved: 0 },
      ],
      incoming: [],
    });
  });

  it("tout perdu se confirme, et le transit se vide", async () => {
    const [lyon, bellecour, road] = [await warehouse(), await shop(), await transit()];
    await stock(lyon, "TEE", 3);
    const id = await shipped(lyon, bellecour, { TEE: 3 });
    await step(id, "receive", { everythingLost: true }).expect(204);
    expect([...(await onHand("TEE")).keys()]).toEqual([]);
    const left = await ctx.prisma.folieShopStockLevel.findMany({ where: { locationId: road.id } });
    expect(left.map((row) => row.onHand)).toEqual([0]);
    expect(await expectBooksBalanced()).toBe(0n);
  });

  it("des pièces introuvables : retour au brouillon, la ligne baisse, et il repart", async () => {
    const [lyon, bellecour] = [await warehouse(), await shop()];
    await transit();
    await stock(lyon, "TEE", 5);
    const id = await draft(lyon, bellecour, { TEE: 5 });
    await step(id, "prepare").expect(204);
    await step(id, "reopen").expect(204);
    expect((await onHand("TEE")).get(lyon.id)?.available).toBe(5);
    await admin().put(`${TRANSFERS}/${id}/lines/TEE`).send({ quantity: 4 }).expect(204);
    await step(id, "prepare").expect(204);
    await pickAsProposed(id);
    await step(id, "ship").expect(204);
    await expectBooksBalanced();
  });

  it("sans transit, l'expédition dit de l'ouvrir et ne change rien", async () => {
    const [lyon, bellecour] = [await warehouse(), await shop()];
    await stock(lyon, "TEE", 2);
    const id = await draft(lyon, bellecour, { TEE: 2 });
    await step(id, "prepare").expect(204);
    await pickAsProposed(id);
    const refused = await step(id, "ship").expect(409);
    expect(jsonBody<{ message: string }>(refused).message).toMatch(/Ouvrez le transit/);
    expect((await onHand("TEE")).get(lyon.id)).toMatchObject({ onHand: 2, reserved: 2 });
  });

  it("le trajet vers son propre en-ligne renvoie à l'allocation ; un en-ligne se sert depuis une boutique", async () => {
    const [lyon, bellecour] = [await warehouse(), await shop()];
    await transit();
    const web = await online(lyon.id);
    const refused = await admin()
      .post(TRANSFERS)
      .set(INTENT_KEY, freshIntent())
      .send({ originLocationId: lyon.id, destinationLocationId: web, lines: [] })
      .expect(409);
    expect(jsonBody<{ message: string }>(refused).message).toContain("Allouez");
    await stock(bellecour, "TEE", 2);
    const id = await shipped(bellecour, { id: web }, { TEE: 2 });
    await admin().put(`${TRANSFERS}/${id}/counts/TEE`).send({ counted: 2 }).expect(204);
    await step(id, "receive").expect(204);
    const held = await admin().get(`${LOCATIONS}/${web}/items`).expect(200);
    expect(jsonBody<readonly object[]>(held)).toMatchObject([
      { sku: "TEE", available: 2, bins: [{ binId: lyon.bin, quantity: 2 }] },
    ]);
  });

  it("le retard se lit sur l'horloge ; la destination attendue ne s'archive pas", async () => {
    const [lyon, bellecour] = [await warehouse(), await shop()];
    await transit();
    await stock(lyon, "TEE", 1);
    const id = await shipped(lyon, bellecour, { TEE: 1 });
    const late = async () =>
      jsonBody<readonly { late: boolean }[]>(await admin().get(TRANSFERS).expect(200)).map(
        (transfer) => transfer.late,
      );
    expect(await late()).toEqual([false]);
    clock.shiftMs = 9 * DAY_MS;
    expect(await late()).toEqual([true]);
    const refused = await admin().post(`${LOCATIONS}/${bellecour.id}/archive`).expect(409);
    expect(jsonBody<{ message: string }>(refused).message).toContain((await read(id)).reference);
  });

  it("la base fige un transfert terminé, ses lignes et ses lectures", async () => {
    const [lyon, bellecour] = [await warehouse(), await shop()];
    await transit();
    await stock(lyon, "TEE", 2);
    const id = await shipped(lyon, bellecour, { TEE: 2 });
    await step(id, "arrival-scans", { scans: [{ scanId: "x", code: "?" }] }).expect(204);
    await admin().post(`${TRANSFERS}/${id}/scans/x/dismiss?phase=arrival`).expect(204);
    await admin().put(`${TRANSFERS}/${id}/counts/TEE`).send({ counted: 2 }).expect(204);
    await expect(
      ctx.prisma.folieShopStockTransfer.updateMany({ data: { status: "prepared" } }),
    ).rejects.toThrow(/ne passe pas de/);
    await step(id, "receive").expect(204);
    const writes = [
      ctx.prisma.folieShopStockTransfer.updateMany({ data: { expectedArrivalOn: null } }),
      ctx.prisma.folieShopStockTransfer.deleteMany(),
      ctx.prisma.folieShopStockTransferLine.updateMany({ data: { quantity: 9 } }),
      ctx.prisma.folieShopStockTransferPick.deleteMany(),
      ctx.prisma.folieShopStockTransferCount.updateMany({ data: { counted: 1 } }),
      ctx.prisma.folieShopStockTransferScan.deleteMany(),
    ];
    for (const result of await Promise.allSettled(writes)) {
      expect(result.status).toBe("rejected");
    }
  });
});

describe("Folie Shop — les gestes lancés ensemble", () => {
  it("deux expéditions du même transfert : une seule fait partir les pièces", async () => {
    const [lyon, bellecour] = [await warehouse(), await shop()];
    await transit();
    await stock(lyon, "TEE", 4);
    const id = await draft(lyon, bellecour, { TEE: 2 });
    await step(id, "prepare").expect(204);
    await pickAsProposed(id);
    expect(statuses(await Promise.all([step(id, "ship"), step(id, "ship")]))).toEqual([204, 409]);
    expect((await onHand("TEE")).get(lyon.id)).toMatchObject({ onHand: 2, reserved: 0 });
    await expectBooksBalanced();
  });

  it("expédier et annuler, préparer deux fois, réceptionner deux fois : un seul gagnant", async () => {
    const [lyon, bellecour] = [await warehouse(), await shop()];
    await transit();
    await stock(lyon, "TEE", 9);
    const id = await draft(lyon, bellecour, { TEE: 2 });
    expect(statuses(await Promise.all([step(id, "prepare"), step(id, "prepare")]))).toEqual([
      204, 409,
    ]);
    await pickAsProposed(id);
    expect(statuses(await Promise.all([step(id, "ship"), step(id, "cancel")]))).toEqual([204, 409]);
    const other = await shipped(lyon, bellecour, { TEE: 3 });
    await admin().put(`${TRANSFERS}/${other}/counts/TEE`).send({ counted: 3 }).expect(204);
    expect(statuses(await Promise.all([step(other, "receive"), step(other, "receive")]))).toEqual([
      204, 409,
    ]);
    expect((await onHand("TEE")).get(bellecour.id)?.onHand).toBe(3);
    await expectBooksBalanced();
  });

  it("deux préparations sur les dernières pièces : la seconde lit ce qui reste", async () => {
    const [lyon, bellecour] = [await warehouse(), await shop()];
    await stock(lyon, "TEE", 3);
    const ids = [
      await draft(lyon, bellecour, { TEE: 2 }),
      await draft(lyon, bellecour, { TEE: 2 }),
    ];
    const responses = await Promise.all(ids.map((id) => step(id, "prepare")));
    expect(statuses(responses)).toEqual([204, 409]);
    const refused = responses.find((response) => response.status === 409);
    expect(refused?.text).toContain("il n'en reste que 1");
    expect((await onHand("TEE")).get(lyon.id)).toMatchObject({ reserved: 2, available: 1 });
    await expectBooksBalanced();
  });

  it("une préparation et un panier sur la dernière pièce de l'en-ligne : un seul la promet", async () => {
    const [lyon, bellecour] = [await warehouse(), await shop()];
    const web = await online(lyon.id);
    await stock({ id: web, bin: lyon.bin }, "TEE", 1);
    const id = await draft({ id: web, bin: lyon.bin }, bellecour, { TEE: 1 });
    const [prepare, cart] = await Promise.allSettled([
      step(id, "prepare"),
      reserve(web, "TEE", 1, 15 * MINUTE_MS),
    ]);
    const prepared = prepare.status === "fulfilled" ? prepare.value.status : 0;
    expect([prepared, cart.status]).toEqual(
      prepared === 204 ? [204, "rejected"] : [409, "fulfilled"],
    );
    expect((await onHand("TEE")).get(web)).toMatchObject({ reserved: 1, available: 0 });
    await expectBooksBalanced();
  });

  it("deux transferts croisés des mêmes SKU partent ensemble sans s'interbloquer", async () => {
    const [lyon, bellecour] = [await warehouse(), await shop()];
    await transit();
    for (const place of [lyon, bellecour]) {
      await stock(place, "CAP", 5);
      await stock(place, "TEE", 5);
    }
    const ids = [
      await draft(lyon, bellecour, { TEE: 2, CAP: 2 }),
      await draft(bellecour, lyon, { CAP: 3, TEE: 3 }),
    ];
    for (const id of ids) {
      await step(id, "prepare").expect(204);
      await pickAsProposed(id);
    }
    expect(statuses(await Promise.all(ids.map((id) => step(id, "ship"))))).toEqual([204, 204]);
    await expectBooksBalanced();
  });

  it("deux désallocations des dernières pièces : une seule passe", async () => {
    const lyon = await warehouse();
    const web = await online(lyon.id);
    await stock({ id: web, bin: lyon.bin }, "TEE", 3);
    const take = () =>
      admin()
        .post(`${STOCK}/allocations`)
        .set(INTENT_KEY, freshIntent())
        .send({
          onlineLocationId: web,
          direction: "deallocate",
          lines: [{ binId: lyon.bin, sku: "TEE", quantity: 2 }],
        });
    expect(statuses(await Promise.all([take(), take()]))).toEqual([201, 409]);
    expect((await onHand("TEE")).get(web)?.onHand).toBe(1);
    await expectBooksBalanced();
  });
});

describe("Folie Shop — allouer et ranger", () => {
  it("propose les adresses, alloue ce qu'on renvoie, et une réservation échue ne retient rien", async () => {
    const lyon = await warehouse();
    const web = await online(lyon.id);
    const [a, b] = [await addBin(lyon.id, "A-1"), await addBin(lyon.id, "B-1")];
    await stock({ id: lyon.id, bin: a }, "TEE", 2);
    await stock({ id: lyon.id, bin: b }, "TEE", 2);
    await stock({ id: web, bin: b }, "TEE", 1);
    const before = await expectBooksBalanced();
    const request = {
      onlineLocationId: web,
      direction: "allocate",
      lines: [{ sku: "TEE", quantity: 3 }],
    };
    const proposal = jsonBody<
      readonly { available: number; bins: readonly { binId: string; quantity: number }[] }[]
    >(await admin().post(`${STOCK}/allocations/proposal`).send(request).expect(200));
    expect(proposal).toMatchObject([
      {
        available: 4,
        bins: [
          { binId: b, quantity: 2 },
          { binId: a, quantity: 1 },
        ],
      },
    ]);
    const lines = (proposal[0]?.bins ?? []).map(({ binId, quantity }) => ({
      binId,
      sku: "TEE",
      quantity,
    }));
    await created(`${STOCK}/allocations`, { ...request, lines });
    expect((await onHand("TEE")).get(web)?.onHand).toBe(4);

    await reserve(web, "TEE", 4, MINUTE_MS);
    const all = {
      onlineLocationId: web,
      direction: "deallocate",
      lines: [{ binId: b, sku: "TEE", quantity: 3 }],
    };
    const refused = await admin()
      .post(`${STOCK}/allocations`)
      .set(INTENT_KEY, freshIntent())
      .send(all)
      .expect(409);
    expect(jsonBody<{ message: string }>(refused).message).toContain("il n'en reste que 0");
    clock.shiftMs = 2 * MINUTE_MS;
    expect((await onHand("TEE")).get(web)).toMatchObject({ reserved: 0, available: 4 });
    await created(`${STOCK}/allocations`, all);
    expect(await expectBooksBalanced()).toBe(before);
    const facts = await ctx.prisma.activityEvent.findMany({
      where: { type: { in: ["folie_shop_stock.allocated", "folie_shop_stock.deallocated"] } },
    });
    expect(facts).toHaveLength(2);
  });

  it("range les pièces réservées de l'en-ligne sur les adresses de l'entrepôt, sans toucher aux siennes", async () => {
    const lyon = await warehouse();
    const web = await online(lyon.id);
    const aisle = await addBin(lyon.id, "A-1");
    await stock(lyon, "TEE", 5);
    await stock({ id: web, bin: lyon.bin }, "TEE", 2);
    await reserve(web, "TEE", 2, 15 * MINUTE_MS);
    const move = (quantity: number) =>
      admin()
        .post(`${STOCK}/bin-moves`)
        .set(INTENT_KEY, freshIntent())
        .send({
          locationId: web,
          lines: [{ sku: "TEE", fromBinId: lyon.bin, toBinId: aisle, quantity }],
        });
    const short = await move(3).expect(409);
    expect(jsonBody<{ message: string }>(short).message).toContain("adresse « GENERAL »");
    await move(2).expect(201);
    const item = await admin().get(`${STOCK}/items/TEE`).expect(200);
    expect(jsonBody<object>(item)).toMatchObject({
      locations: [
        { locationId: web, reserved: 2, bins: [{ binCode: "A-1", quantity: 2 }] },
        { locationId: lyon.id, bins: [{ binCode: "GENERAL", quantity: 5 }] },
      ],
    });
    await expectBooksBalanced();
  });
});

describe("Folie Shop — les droits des transferts", () => {
  it("sans le droit du stock, rien ; en lecture, pas de geste ; et aucun montant ne paraît", async () => {
    const [lyon, bellecour] = [await warehouse(), await shop()];
    await transit();
    await stock(lyon, "TEE", 2, 98_765n);
    const id = await shipped(lyon, bellecour, { TEE: 2 });
    const role = (key: string, resource: string, action: string) =>
      admin()
        .post("/admin/staff-roles")
        .send({ key, label: key, grants: [{ resource, action }] })
        .expect(201);
    await role("direction", "folie_shop_stock_value", "write");
    await role("lecture", "folie_shop_stock", "read");
    const director = await staffWithRole(ctx, "directrice", "direction");
    const reader = await staffWithRole(ctx, "lecteur", "lecture");

    const reads = [
      TRANSFERS,
      `${TRANSFERS}/${id}`,
      `${TRANSFERS}/${id}/picking-list`,
      `${STOCK}/on-hand?sku=TEE`,
      `${STOCK}/incoming?sku=TEE`,
      `${STOCK}/items/TEE`,
      `${LOCATIONS}/${lyon.id}/items`,
    ];
    for (const path of reads) {
      await ctx.http().get(path).expect(401);
      await director.agent.get(path).expect(403);
      const seen = await reader.agent.get(path).expect(200);
      expect(JSON.stringify(seen.body)).not.toMatch(/cents|value|98765|49382|49383/i);
    }
    const writes = [
      `${TRANSFERS}/${id}/prepare`,
      `${TRANSFERS}/${id}/receive`,
      `${STOCK}/allocations`,
      `${STOCK}/bin-moves`,
    ];
    for (const path of writes) {
      await reader.agent.post(path).set(INTENT_KEY, freshIntent()).send({}).expect(403);
      await director.agent.post(path).set(INTENT_KEY, freshIntent()).send({}).expect(403);
    }
  });
});
