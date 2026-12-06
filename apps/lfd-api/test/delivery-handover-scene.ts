/**
 * La scène des gestes qui remettent à la porte — « Remis au client » (B1) et
 * « Déposé avec preuve » (B2), `documentation/livraisons/livreur/a-la-porte.md`.
 * Une tournée d'un arrêt chargé, affectée à un livreur, partie par lui ; le
 * rôle qui porte `delivery_doorstep`.
 *
 * Ce fichier n'est pas une suite (`.ts`, pas `.e2e-spec.ts`).
 */
import type { MyDeliveryRoundView } from "@lfd/backoffice-contracts";
import type request from "supertest";

import { declareBins, loadBin } from "./delivery-loading-scene.js";
import { MY_ROUND } from "./delivery-driver-scene.js";
import { addVehicle, admin, assign, openRound, ROUNDS, roundOf } from "./delivery-rounds-scene.js";
import { DRIVER_ROLE } from "./delivery-driver-scene.js";
import { seedLocatedDelivery } from "./delivery-routing-scene.js";
import { jsonBody, serviceDay, type E2eContext } from "./e2e-harness.js";

export const DOOR_DAY = serviceDay();
const POINT = { lat: 45.6, lng: 6.1 };
export const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46]);
export const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00]);

/** Le rôle livreur des scènes — UNE définition, celle de `delivery-driver-scene.ts`. */
export const DOOR_ROLE = DRIVER_ROLE;

export interface DoorDriver {
  readonly id: string;
  readonly agent: request.Agent;
}

export interface DepartedStop {
  readonly roundId: string;
  readonly orderId: string;
  readonly stopId: string;
}

export async function myRound(agent: request.Agent, roundId: string): Promise<MyDeliveryRoundView> {
  return jsonBody<MyDeliveryRoundView>(await agent.get(`${MY_ROUND}/${roundId}`).expect(200));
}

/** Une tournée d'un arrêt chargé, affectée à `driver`, partie par lui. */
/**
 * `beforeDeparture` : ce qui se règle juste avant « Commencer ma tournée » —
 * ce que le départ figera (B3 bis : la règle d'avance à la porte).
 */
export async function departedStop(
  ctx: E2eContext,
  driver: DoorDriver,
  beforeDeparture: (orderId: string) => Promise<void> = () => Promise.resolve(),
): Promise<DepartedStop> {
  const roundId = await openRound(ctx, DOOR_DAY, await addVehicle(ctx, "Kangoo"));
  const orderId = await seedLocatedDelivery(ctx, DOOR_DAY, POINT);
  await assign(ctx, DOOR_DAY, roundId, orderId);
  const bins = await declareBins(ctx, orderId, 1);
  await loadBin(ctx, roundId, { binId: bins[0] ?? "" }).expect(204);
  const { version } = await roundOf(ctx, DOOR_DAY, roundId);
  await admin(ctx)
    .put(`${ROUNDS}/${roundId}/driver`)
    .send({ staffUserId: driver.id, version })
    .expect(204);
  await beforeDeparture(orderId);
  await driver.agent
    .post(`${MY_ROUND}/${roundId}/departure`)
    .send({ version: (await myRound(driver.agent, roundId)).version })
    .expect(204);
  const stop = await ctx.prisma.deliveryRoundStop.findFirstOrThrow({
    where: { orderId },
    select: { id: true },
  });
  return { roundId, orderId, stopId: stop.id };
}

export async function orderStatus(ctx: E2eContext, orderId: string): Promise<string> {
  const order = await ctx.prisma.order.findUniqueOrThrow({
    where: { id: orderId },
    select: { status: true },
  });
  return order.status;
}

/**
 * Une tournée de `count` arrêts chargés, affectée à `driver`, partie par lui ;
 * les arrêts dans l'ordre de passage (`gps-y-aller-et-position.md`, YA3).
 */
export async function departedStops(
  ctx: E2eContext,
  driver: DoorDriver,
  count: number,
): Promise<{ readonly roundId: string; readonly stops: readonly DepartedStop[] }> {
  const roundId = await openRound(ctx, DOOR_DAY, await addVehicle(ctx, "Kangoo"));
  const orderIds: string[] = [];
  for (let index = 0; index < count; index += 1) {
    const orderId = await seedLocatedDelivery(ctx, DOOR_DAY, POINT);
    await assign(ctx, DOOR_DAY, roundId, orderId);
    const bins = await declareBins(ctx, orderId, 1);
    await loadBin(ctx, roundId, { binId: bins[0] ?? "" }).expect(204);
    orderIds.push(orderId);
  }
  const { version } = await roundOf(ctx, DOOR_DAY, roundId);
  await admin(ctx)
    .put(`${ROUNDS}/${roundId}/driver`)
    .send({ staffUserId: driver.id, version })
    .expect(204);
  await driver.agent
    .post(`${MY_ROUND}/${roundId}/departure`)
    .send({ version: (await myRound(driver.agent, roundId)).version })
    .expect(204);
  const rows = await ctx.prisma.deliveryRoundStop.findMany({
    where: { roundId },
    orderBy: { position: "asc" },
    select: { id: true, orderId: true },
  });
  return {
    roundId,
    stops: rows.flatMap((row) =>
      row.orderId === null ? [] : [{ roundId, orderId: row.orderId, stopId: row.id }],
    ),
  };
}
