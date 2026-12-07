import { addDays, instantToLocal } from "@lfd/contracts";

import { DirectUnitOfWork } from "../../../platform/database/__tests__/direct-unit-of-work.js";
import { HeldAfterCommit } from "../../../platform/database/__tests__/held-after-commit.js";
import { BackgroundWork } from "../../../platform/events/background-work.js";
import { RecordingPublisher } from "../../../platform/events/__tests__/recording-publisher.js";
import { FixedClock } from "../../../platform/time/fixed-clock.js";
import { FixedStaffAuthorDirectory } from "../../../staff/directory/domain/__tests__/fixed-staff-author-directory.js";
import type { ObservedOrder } from "../../channels/commerce/index.js";
import { DeliveryRound } from "../../domain/entities/delivery-round.js";
import { OrderStopLocator, type LocatedOrderStop } from "../../domain/ports/order-stop.locator.js";
import { RecordingStaffNotifier } from "../commands/__tests__/decision-doubles.js";
import {
  binOf,
  InMemoryBins,
  InMemoryStopLoadings,
  stopOf,
} from "../commands/__tests__/loading-doubles.js";
import {
  deliveryOn,
  FixedDeliveryOrders,
  InMemoryDeliveryRounds,
} from "../commands/__tests__/round-doubles.js";
import { ObservedOrderLeftOnRoundBell } from "../observed-order-left-on-round-bell.js";
import { ObservedStopRemoval } from "../observed-stop-removal.js";
import { ObservingOrderRoundDesk } from "../observing-order-round.desk.js";

/**
 * Le guichet des constats, côté livraison : chaque ligne du tableau — tournée
 * partie (l'arrêt se clôt), jamais partie d'un jour passé (bacs déchargés,
 * arrêt retiré), du jour ou à venir (rien de touché, la cloche après la
 * validation). Les jours se lisent relativement à l'horloge du test.
 */
const NOW = new Date(1_900_000_000_000);
const TODAY = instantToLocal(NOW).day;
const DEPARTED = new Date(NOW.getTime() - 5 * 3_600_000);
const LOADED_AT = new Date(NOW.getTime() - 30 * 3_600_000);
const STAFF = "fiche-compta";

function roundOn(serviceDay: string, departedAt: Date | null = null): DeliveryRound {
  return DeliveryRound.restore({
    id: "r_1",
    serviceDay,
    vehicleId: "v_1",
    vehicleName: "Kangoo",
    passage: 1,
    version: 3,
    departedAt,
    driverStaffId: null,
    createdAt: new Date(0),
    updatedAt: new Date(0),
    stops: [
      { kind: "order", id: "r_1_s1", orderId: "o_1", position: 1, closedAt: null },
      { kind: "order", id: "r_1_s2", orderId: "o_2", position: 2, closedAt: null },
    ],
  });
}

/** L'arrêt vivant d'`o_1`, dans `r_1` ; les autres commandes n'en ont pas. */
class OneLiveStop extends OrderStopLocator {
  liveStopOf(orderId: string): Promise<LocatedOrderStop | null> {
    return Promise.resolve(orderId === "o_1" ? { stopId: "r_1_s1", roundId: "r_1" } : null);
  }
}

function scene(round: DeliveryRound, loadedBin = false) {
  const rounds = new InMemoryDeliveryRounds(round);
  const loadings = new InMemoryStopLoadings(
    stopOf("o_1", {
      serviceDay: round.serviceDay,
      departedAt: round.departedAt,
      roundOrderIds: ["o_1", "o_2"],
      loads: loadedBin
        ? [
            {
              id: "l_1",
              binId: "b_1",
              loadedAt: LOADED_AT,
              loadedBy: "staff_7",
              loadedVia: "scan",
              createdAt: LOADED_AT,
            },
          ]
        : [],
    }),
  );
  const bins = new InMemoryBins(binOf("b_1", "o_1", "AAAAAA"), binOf("b_2", "o_1", "BBBBBB"));
  const orders = new FixedDeliveryOrders([deliveryOn("o_1", round.serviceDay)]);
  const events = new RecordingPublisher();
  const notifier = new RecordingStaffNotifier();
  const afterCommit = new HeldAfterCommit();
  const desk = new ObservingOrderRoundDesk(
    new OneLiveStop(),
    rounds,
    orders,
    new ObservedStopRemoval(
      rounds,
      loadings,
      bins,
      orders,
      new FixedStaffAuthorDirectory(),
      events,
    ),
    new ObservedOrderLeftOnRoundBell(notifier, afterCommit, new BackgroundWork()),
    new FixedClock(NOW),
    new DirectUnitOfWork(),
  );
  return { desk, rounds, loadings, events, notifier, afterCommit };
}

function observed(observation: ObservedOrder["observation"], orderId = "o_1"): ObservedOrder {
  return { orderId, observation, staffUserId: STAFF };
}

describe("ObservingOrderRoundDesk — aucune tournée vivante", () => {
  it("rend `none` sans rien écrire", async () => {
    const { desk, rounds, events } = scene(roundOn(TODAY));

    await expect(desk.observe(observed("cancelled", "o_9"))).resolves.toEqual({ kind: "none" });

    expect(rounds.saved).toEqual([]);
    expect(events.traced).toEqual([]);
  });
});

describe("ObservingOrderRoundDesk — tournée partie, arrêt ouvert", () => {
  it.each([["cancelled"], ["received"]] as const)(
    "%s : l'arrêt se clôt, les autres restent ouverts",
    async (observation) => {
      const { desk, rounds } = scene(roundOn(addDays(TODAY, -1), DEPARTED));

      const outcome = await desk.observe(observed(observation));

      expect(outcome).toEqual({
        kind: "stop_closed",
        vehicleName: "Kangoo",
        serviceDay: addDays(TODAY, -1),
      });
      const saved = await rounds.load("r_1");
      expect(saved?.hasClosed("r_1_s1")).toBe(true);
      expect(saved?.liveStops.map((stop) => stop.id)).toEqual(["r_1_s2"]);
    },
  );
});

describe("ObservingOrderRoundDesk — tournée jamais partie, d'un jour passé", () => {
  it("décharge le bac chargé, puis retire l'arrêt, journalisés", async () => {
    const { desk, rounds, loadings, events, notifier, afterCommit } = scene(
      roundOn(addDays(TODAY, -1)),
      true,
    );

    const outcome = await desk.observe(observed("cancelled"));
    await afterCommit.commit();

    expect(outcome).toEqual({
      kind: "stop_removed",
      vehicleName: "Kangoo",
      serviceDay: addDays(TODAY, -1),
      unloadedBins: 1,
    });
    expect(loadings.stored("o_1")?.loads).toEqual([
      expect.objectContaining({ binId: "b_1", loadedAt: null, loadedBy: null, loadedVia: null }),
    ]);
    const saved = await rounds.load("r_1");
    expect(saved?.liveStops.map((stop) => stop.id)).toEqual(["r_1_s2"]);
    expect(saved?.hasClosed("r_1_s1")).toBe(false);
    expect(events.factTypes()).toEqual(["delivery_bin.unloaded", "delivery_round.stop_removed"]);
    expect(notifier.notified).toEqual([]);
  });

  it("sans bac chargé : l'arrêt seul est retiré, rien à décharger", async () => {
    const { desk, loadings, events } = scene(roundOn(addDays(TODAY, -3)));

    const outcome = await desk.observe(observed("received"));

    expect(outcome).toMatchObject({ kind: "stop_removed", unloadedBins: 0 });
    expect(loadings.saves).toEqual([]);
    expect(events.factTypes()).toEqual(["delivery_round.stop_removed"]);
  });
});

describe("ObservingOrderRoundDesk — tournée du jour ou à venir, pas partie", () => {
  it.each([
    ["du jour", TODAY],
    ["à venir", addDays(TODAY, 2)],
  ])("%s : rien n'est touché, la cloche sonne APRÈS la validation", async (_, day) => {
    const { desk, rounds, loadings, events, notifier, afterCommit } = scene(roundOn(day), true);

    const outcome = await desk.observe(observed("cancelled"));

    expect(outcome).toEqual({ kind: "left_on_round", vehicleName: "Kangoo", serviceDay: day });
    expect(rounds.saved).toEqual([]);
    expect(loadings.saves).toEqual([]);
    expect(events.traced).toEqual([]);
    expect(notifier.notified).toEqual([]);

    await afterCommit.commit();
    expect(notifier.notified).toEqual([
      expect.objectContaining({
        kind: "delivery.observed_order_on_round",
        audience: "delivery_rounds:write",
        link: `/livraison/tournees?jour=${day}`,
        idempotencyKey: "notification:delivery.observed_order_on_round:o_1:cancelled",
        occurredAt: NOW,
      }),
    ]);
    expect(notifier.notified[0]?.body).toContain("ORD-o_1 a été constatée annulée");
    expect(notifier.notified[0]?.body).toContain("« Retirer de la tournée »");
  });

  it("un constat refusé plus loin ne sonne pas : la cloche part avec la validation", async () => {
    const { desk, notifier, afterCommit } = scene(roundOn(TODAY));

    await desk.observe(observed("received"));
    afterCommit.discard();
    await afterCommit.commit();

    expect(notifier.notified).toEqual([]);
  });
});
