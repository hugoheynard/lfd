/**
 * E2E des **réservations du stock de la Folie Shop** — poser, consommer,
 * relâcher, expirer, et le balayage `POST /folie-shop/admin/stock/reservations/sweep`
 * (`documentation/folie-shop/plan-stock.md`, § 5.4, lot S2).
 *
 * Ce que ces e2e éprouvent et qu'aucun test unitaire ne peut prouver : deux
 * poses de la dernière pièce lancées ensemble n'en laissent passer qu'une ;
 * l'expiration et la consommation d'une même réservation, lancées ensemble,
 * n'ont qu'un gagnant et le réservé ne baisse qu'une fois ; la consommation,
 * le réservé et le registre partent dans une seule transaction ; la base
 * refuse de réécrire une réservation terminée ou de la supprimer.
 */
import { CommandBus } from "@nestjs/cqrs";

import { PostStockMovementsCommand } from "../src/folie-shop/stock/ledger/application/post-stock-movements.js";
import type { StockPostingLine } from "../src/folie-shop/stock/ledger/domain/stock-posting-line.js";
import { ConsumeStockReservationsCommand } from "../src/folie-shop/stock/reservation/application/consume-stock-reservations.js";
import {
  PlaceStockReservationsCommand,
  type ReservationRequest,
} from "../src/folie-shop/stock/reservation/application/place-stock-reservations.js";
import { ReleaseStockReservationsCommand } from "../src/folie-shop/stock/reservation/application/release-stock-reservations.js";
import type { StockReservationHolder } from "../src/folie-shop/stock/reservation/domain/entities/stock-reservation.js";
import type { Instant } from "../src/platform/context/request-context.js";
import { Clock } from "../src/platform/time/clock.js";
import { SystemClock } from "../src/platform/time/system-clock.js";
import { bootstrapE2e, E2E_STAFF_SUB, jsonBody, type E2eContext } from "./e2e-harness.js";
import { ADMIN_VERIFIER_OVERRIDE } from "./delivery-rounds-scene.js";
import { INTENT_KEY, freshIntent } from "./intent-key.js";
import { TEST_RECOMPUTE_TOKEN } from "./setup-env.js";

const LOCATIONS = "/folie-shop/admin/stock/locations";
const SWEEP = "/folie-shop/admin/stock/reservations/sweep";
const VALUE_CHECKS = "/folie-shop/admin/stock-value/checks";
const SKU = "TSH-001-M";
const MINUTE = 60_000;

/** L'horloge du serveur, qu'un test peut avancer pour rendre une réservation échue. */
class ShiftableClock extends SystemClock {
  shiftMs = 0;

  override now(): Instant {
    return new Date(super.now().getTime() + this.shiftMs);
  }
}

interface LocationView {
  readonly id: string;
  readonly bins: readonly { readonly id: string }[];
}

const clock = new ShiftableClock();
let ctx: E2eContext;

beforeAll(async () => {
  ctx = await bootstrapE2e({
    overrides: [ADMIN_VERIFIER_OVERRIDE, { token: Clock, value: clock }],
  });
});

afterAll(async () => {
  await ctx.close();
});

beforeEach(async () => {
  await ctx.reset();
  clock.shiftMs = 0;
});

const admin = () => ctx.asSub(E2E_STAFF_SUB);
const bus = () => ctx.app.get(CommandBus);

/** Un entrepôt et son adresse GENERAL, garni de `quantity` pièces. */
async function stockedWarehouse(quantity: number): Promise<{ id: string; bin: string }> {
  const created = await admin()
    .post(LOCATIONS)
    .set(INTENT_KEY, freshIntent())
    .send({ kind: "warehouse", name: "Entrepôt de Lyon" })
    .expect(201);
  const { id } = jsonBody<{ id: string }>(created);
  const view = jsonBody<LocationView>(await admin().get(`${LOCATIONS}/${id}`).expect(200));
  const bin = view.bins[0]?.id ?? "";
  await bus().execute<PostStockMovementsCommand, void>(
    new PostStockMovementsCommand({ type: "e2e", id: freshIntent() }, [
      {
        kind: "entry",
        reason: "receipt",
        itemRef: SKU,
        unit: "piece",
        quantity,
        valueMillicents: BigInt(quantity) * 1_000n,
        place: { locationId: id, binId: bin },
      },
    ]),
  );
  return { id, bin };
}

function place(
  holder: StockReservationHolder,
  lines: readonly ReservationRequest[],
  ttlMs: number | null = 15 * MINUTE,
): Promise<void> {
  const expiresAt = ttlMs === null ? null : new Date(clock.now().getTime() + ttlMs);
  return bus().execute<PlaceStockReservationsCommand, void>(
    new PlaceStockReservationsCommand(holder, lines, expiresAt, "internal"),
  );
}

function consume(
  holder: StockReservationHolder,
  lines: readonly StockPostingLine[],
): Promise<void> {
  return bus().execute<ConsumeStockReservationsCommand, void>(
    new ConsumeStockReservationsCommand(holder, { type: "e2e-order", id: holder.id }, lines),
  );
}

function exitOf(locationId: string, binId: string, quantity: number): StockPostingLine {
  return {
    kind: "exit",
    reason: "write_off",
    itemRef: SKU,
    quantity,
    place: { locationId, binId },
  };
}

async function allocation(locationId: string): Promise<{ onHand: number; reserved: number }> {
  const row = await ctx.prisma.folieShopStockAllocation.findUnique({
    where: { locationId_itemRef_lotRef: { locationId, itemRef: SKU, lotRef: "NONE" } },
  });
  return { onHand: row?.onHand ?? 0, reserved: row?.reserved ?? 0 };
}

/** Le réservé égale la somme des réservations vivantes, et le registre égale la valeur. */
async function expectBooksBalanced(locationId: string): Promise<void> {
  const live = await ctx.prisma.folieShopStockReservation.findMany({
    where: { locationId, itemRef: SKU, state: "live" },
  });
  expect((await allocation(locationId)).reserved).toBe(
    live.reduce((sum, reservation) => sum + reservation.quantity, 0),
  );
  expect(jsonBody<unknown[]>(await admin().get(VALUE_CHECKS).expect(200))).toEqual([]);
}

function runSweep() {
  return ctx.http().post(SWEEP).set("x-lfc-recompute-token", TEST_RECOMPUTE_TOKEN);
}

describe("Folie Shop — les réservations du stock", () => {
  it("pose, consomme : le réservé baisse et les pièces sortent dans la même transaction", async () => {
    const warehouse = await stockedWarehouse(3);
    const cart = { type: "cart", id: freshIntent() };
    await place(cart, [{ locationId: warehouse.id, itemRef: SKU, quantity: 2 }]);
    expect(await allocation(warehouse.id)).toEqual({ onHand: 3, reserved: 2 });

    await consume(cart, [exitOf(warehouse.id, warehouse.bin, 2)]);
    expect(await allocation(warehouse.id)).toEqual({ onHand: 1, reserved: 0 });
    const exited = await ctx.prisma.folieShopStockMovement.findMany({
      where: { reason: "write_off" },
    });
    expect(exited.map((movement) => [movement.delta, movement.sourceId])).toEqual([[-2, cart.id]]);
    await expect(consume(cart, [exitOf(warehouse.id, warehouse.bin, 2)])).rejects.toThrow(
      /n'a plus aucune réservation en cours/u,
    );
    await expectBooksBalanced(warehouse.id);
  });

  it("une sortie refusée par le registre annule la consommation", async () => {
    const warehouse = await stockedWarehouse(2);
    const cart = { type: "cart", id: freshIntent() };
    await place(cart, [{ locationId: warehouse.id, itemRef: SKU, quantity: 2 }]);
    await expect(consume(cart, [exitOf(warehouse.id, "absent-bin", 2)])).rejects.toThrow();
    expect(await allocation(warehouse.id)).toEqual({ onHand: 2, reserved: 2 });
    expect(await ctx.prisma.folieShopStockReservation.count({ where: { state: "live" } })).toBe(1);
  });

  it("deux poses de la dernière pièce lancées ensemble : une seule passe", async () => {
    const warehouse = await stockedWarehouse(1);
    const line = { locationId: warehouse.id, itemRef: SKU, quantity: 1 };
    const results = await Promise.allSettled([
      place({ type: "cart", id: freshIntent() }, [line]),
      place({ type: "cart", id: freshIntent() }, [line]),
    ]);
    expect(results.map((result) => result.status).sort()).toEqual(["fulfilled", "rejected"]);
    const refused = results.find((result) => result.status === "rejected");
    expect(refused?.status === "rejected" ? String(refused.reason) : "").toMatch(
      /n'est plus disponible/u,
    );
    expect(await allocation(warehouse.id)).toEqual({ onHand: 1, reserved: 1 });
    await expectBooksBalanced(warehouse.id);
  });

  it("une pose fait expirer l'échue qui tenait la dernière pièce", async () => {
    const warehouse = await stockedWarehouse(1);
    const line = { locationId: warehouse.id, itemRef: SKU, quantity: 1 };
    await place({ type: "cart", id: freshIntent() }, [line], MINUTE);
    clock.shiftMs = 2 * MINUTE;
    await place({ type: "cart", id: freshIntent() }, [line]);
    const states = await ctx.prisma.folieShopStockReservation.findMany({
      orderBy: { placedAt: "asc" },
    });
    expect(states.map((reservation) => reservation.state)).toEqual(["expired", "live"]);
    await expectBooksBalanced(warehouse.id);
  });

  it("expiration et consommation de la même réservation lancées ensemble : un seul gagnant", async () => {
    const warehouse = await stockedWarehouse(1);
    const cart = { type: "cart", id: freshIntent() };
    await place(cart, [{ locationId: warehouse.id, itemRef: SKU, quantity: 1 }], MINUTE);
    clock.shiftMs = 2 * MINUTE;

    const [swept, consumed] = await Promise.allSettled([
      runSweep(),
      consume(cart, [exitOf(warehouse.id, warehouse.bin, 1)]),
    ]);
    const expiredBySweep =
      swept.status === "fulfilled" ? jsonBody<{ expired: number }>(swept.value).expired : -1;
    const [reservation] = await ctx.prisma.folieShopStockReservation.findMany();
    if (consumed.status === "fulfilled") {
      expect(expiredBySweep).toBe(0);
      expect(reservation?.state).toBe("consumed");
      expect(await allocation(warehouse.id)).toEqual({ onHand: 0, reserved: 0 });
    } else {
      expect(expiredBySweep).toBe(1);
      expect(reservation?.state).toBe("expired");
      expect(await allocation(warehouse.id)).toEqual({ onHand: 1, reserved: 0 });
    }
    await expectBooksBalanced(warehouse.id);
  });

  it("relâche et consommation lancées ensemble : le réservé ne baisse qu'une fois", async () => {
    const warehouse = await stockedWarehouse(2);
    const cart = { type: "cart", id: freshIntent() };
    await place(cart, [{ locationId: warehouse.id, itemRef: SKU, quantity: 2 }]);
    await Promise.allSettled([
      bus().execute(new ReleaseStockReservationsCommand(cart)),
      consume(cart, [exitOf(warehouse.id, warehouse.bin, 2)]),
    ]);
    const { reserved } = await allocation(warehouse.id);
    expect(reserved).toBe(0);
    await expectBooksBalanced(warehouse.id);
  });

  it("le balayage fait expirer les échues, rejoué il ne refait rien, et demande le jeton", async () => {
    const warehouse = await stockedWarehouse(3);
    await place(
      { type: "cart", id: freshIntent() },
      [{ locationId: warehouse.id, itemRef: SKU, quantity: 1 }],
      MINUTE,
    );
    await place(
      { type: "transfer", id: freshIntent() },
      [{ locationId: warehouse.id, itemRef: SKU, quantity: 1 }],
      null,
    );
    clock.shiftMs = 2 * MINUTE;

    await ctx.http().post(SWEEP).expect(401);
    expect(jsonBody<{ expired: number }>(await runSweep().expect(200))).toEqual({ expired: 1 });
    expect(jsonBody<{ expired: number }>(await runSweep().expect(200))).toEqual({ expired: 0 });
    expect(await allocation(warehouse.id)).toEqual({ onHand: 3, reserved: 1 });
    await expectBooksBalanced(warehouse.id);
  });

  it("la base refuse de réécrire une réservation terminée, et de la supprimer", async () => {
    const warehouse = await stockedWarehouse(1);
    const cart = { type: "cart", id: freshIntent() };
    await place(cart, [{ locationId: warehouse.id, itemRef: SKU, quantity: 1 }]);
    await bus().execute(new ReleaseStockReservationsCommand(cart));
    await expect(
      ctx.prisma
        .$executeRaw`UPDATE "folie_shop"."stock_reservation" SET "state" = 'live', "ended_at" = NULL`,
    ).rejects.toThrow();
    await expect(
      ctx.prisma.$executeRaw`DELETE FROM "folie_shop"."stock_reservation"`,
    ).rejects.toThrow();
    await expect(
      ctx.prisma.$executeRaw`UPDATE "folie_shop"."stock_allocation" SET "reserved" = "on_hand" + 1`,
    ).rejects.toThrow();
  });
});
