/**
 * E2E du **constat qui prévient la livraison** (`ObservedOrderRoundDesk`,
 * `documentation/livraisons/tournees/plan-le-constat-previent-la-livraison.md`).
 *
 * Ce que seul le vrai Postgres prouve :
 * - une livraison sur une tournée d'HIER restée au dépôt, son bac chargé :
 *   « Constater l'annulation » passe — dans la même transaction, le bac est
 *   déchargé et l'arrêt retiré dans la transaction du constat ;
 * - la même, « Enregistrer le retrait » : la tournée jamais partie ne refuse
 *   plus, le retrait est gravé, l'arrêt retiré et le bac déchargé.
 *
 * La tournée du jour, intouchée et sa cloche, est dans
 * `order-observed-cancellation-delivery.e2e-spec.ts`.
 *
 * Doublées : la signature du jeton, et l'horloge, épinglée hier matin pour
 * composer et charger la tournée d'hier.
 */
import { addDays, instantToLocal, localToInstant } from "@lfd/contracts";

import { OrderStatus } from "../src/platform/database/client/client.js";
import type { Instant } from "../src/platform/context/request-context.js";
import { Clock } from "../src/platform/time/clock.js";
import { SystemClock } from "../src/platform/time/system-clock.js";
import { declareBins, loadBin } from "./delivery-loading-scene.js";
import {
  addVehicle,
  ADMIN_VERIFIER_OVERRIDE,
  assign,
  forgetCustomer,
  openRound,
  seedDelivery,
} from "./delivery-rounds-scene.js";
import { bootstrapE2e, E2E_STAFF_SUB, type E2eContext } from "./e2e-harness.js";
import { freshIntent, INTENT_KEY } from "./intent-key.js";
import type { ObservedCancellationSeen } from "../src/lafoliecoffee/orders/cancellation/domain/services/observed-cancellation.js";
import {
  cancellationRowOf,
  closeObserved,
  previewObserved,
} from "./order-observed-cancellation-scene.js";

const BASE = "/admin/accounting/adjustments";

/** L'horloge du serveur, épinglée le temps de composer la tournée d'hier. */
class PinnableClock extends SystemClock {
  pinned: Instant | null = null;

  override now(): Instant {
    return this.pinned ?? super.now();
  }
}

const clock = new PinnableClock();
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
  forgetCustomer();
  clock.pinned = null;
});

/** Hier, au jour de Paris — le jour de la tournée restée au dépôt. */
function yesterday(): string {
  return addDays(instantToLocal(new Date()).day, -1);
}

function yesterdayMorning(): Date {
  const instant = localToInstant(yesterday(), "07:00");
  if (instant === null) {
    throw new RangeError(`Instant introuvable : ${yesterday()} 07:00`);
  }
  return instant;
}

interface ParkedScene {
  readonly stopId: string;
  readonly binId: string;
  readonly orderId: string;
  /** Ce que l'auteur a vu à l'aperçu, avant le chargement du bac. */
  readonly seen: ObservedCancellationSeen;
}

/** Le `seen` que l'aperçu montre — la suite attend une commande constatable. */
async function seenOf(orderId: string): Promise<ObservedCancellationSeen> {
  const preview = await previewObserved(ctx, orderId, "not_delivered_by_us");
  if (preview.kind !== "closable") {
    throw new Error(`Aperçu refusé : ${preview.code} — ${preview.message}`);
  }
  return preview.outcome.seen;
}

/** Une livraison d'hier, composée et chargée hier matin ; la tournée n'est jamais partie. */
async function parkedYesterday(): Promise<ParkedScene> {
  const order = await seedDelivery(ctx, yesterday());
  clock.pinned = yesterdayMorning();
  const roundId = await openRound(ctx, yesterday(), await addVehicle(ctx, "Kangoo"));
  const stopId = await assign(ctx, yesterday(), roundId, order.id);
  const [binId = ""] = await declareBins(ctx, order.id, 1);
  clock.pinned = null;
  const seen = await seenOf(order.id);
  clock.pinned = yesterdayMorning();
  await loadBin(ctx, roundId, { binId }).expect(204);
  clock.pinned = null;
  await ctx.drain();
  return { stopId, binId, orderId: order.id, seen };
}

async function stopOf(stopId: string) {
  return ctx.prisma.deliveryRoundStop.findUniqueOrThrow({
    where: { id: stopId },
    select: { removedAt: true, closedAt: true },
  });
}

async function loadedBinCount(binId: string): Promise<number> {
  return ctx.prisma.deliveryBinLoad.count({ where: { binId, loadedAt: { not: null } } });
}

describe("une tournée d'hier, jamais partie, son bac chargé", () => {
  it("🔴 « Constater l'annulation » passe : bac déchargé, arrêt retiré, commande annulée", async () => {
    const scene = await parkedYesterday();

    await closeObserved(ctx, {
      orderId: scene.orderId,
      cause: "not_delivered_by_us",
      keptOrderId: null,
      notifyCustomer: false,
      seen: scene.seen,
    });
    await ctx.drain();

    expect((await cancellationRowOf(ctx, scene.orderId)).status).toBe(OrderStatus.cancelled);
    expect((await stopOf(scene.stopId)).removedAt).not.toBeNull();
    expect(await loadedBinCount(scene.binId)).toBe(0);
  });

  it("🔴 « Enregistrer le retrait » passe : retrait gravé, bac déchargé, arrêt retiré", async () => {
    const scene = await parkedYesterday();

    await ctx
      .asSub(E2E_STAFF_SUB)
      .post(`${BASE}/orders/${scene.orderId}/handover`)
      .set(INTENT_KEY, freshIntent())
      .send({ reasonCode: "not_recorded_in_staff_app" })
      .expect(201);
    await ctx.drain();

    expect(await ctx.prisma.orderHandover.count({ where: { orderId: scene.orderId } })).toBe(1);
    expect((await stopOf(scene.stopId)).removedAt).not.toBeNull();
    expect(await loadedBinCount(scene.binId)).toBe(0);
  });
});
