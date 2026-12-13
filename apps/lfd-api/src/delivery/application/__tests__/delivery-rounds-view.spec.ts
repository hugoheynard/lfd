import { deliveryRoundsDayView, type DeliveryRoundsDayInputs } from "../delivery-rounds-view.js";
import type { RoundRow } from "../../domain/ports/delivery-rounds.reader.js";
import { PlannedTiming } from "../../domain/value-objects/planned-timing.js";

// Des jours comparés entre eux et à un retrait écrit ici — jamais à l'horloge.
const DAY = "2030-03-12";

function inputs(overrides: Partial<DeliveryRoundsDayInputs> = {}): DeliveryRoundsDayInputs {
  return {
    day: DAY,
    places: new Map(),
    rounds: [],
    expected: [],
    composed: new Map(),
    assigned: new Set(),
    drivers: new Set(),
    driverNames: new Map(),
    awaiting: [],
    broughtBack: new Map(),
    loose: new Set(),
    vehicleZones: new Map(),
    ...overrides,
  };
}

const round: RoundRow = {
  id: "r_1",
  vehicleId: "v_1",
  vehicleName: "Kangoo",
  passage: 1,
  version: 3,
  vehicleRetiredAt: null,
  departedAt: null,
  driverStaffId: null,
  returnedAt: null,
  planned: null,
  stops: [{ kind: "order", stopId: "s_1", orderId: "o_1", position: 1 }],
  transfers: new Map(),
};

describe("deliveryRoundsDayView", () => {
  /** Régression (R3c) : un transfert de réassort seul se lisait « 0 commande » au tableau. */
  it("compte à part les commandes et les réassorts d'un arrêt de transfert", () => {
    const view = deliveryRoundsDayView(
      inputs({
        rounds: [
          {
            ...round,
            stops: [{ kind: "transfer", stopId: "s_t", transferId: "t_1", position: 1 }],
            transfers: new Map([
              [
                "t_1",
                { siteId: "site_vv", siteLabel: "Val Village", orderCount: 0, resupplyCount: 2 },
              ],
            ]),
          },
        ],
      }),
    );

    expect(view.rounds[0]?.transferStops).toEqual([
      {
        stopId: "s_t",
        transferId: "t_1",
        siteLabel: "Val Village",
        siteId: "site_vv",
        position: 1,
        orderCount: 0,
        resupplyCount: 2,
      },
    ]);
  });

  it("rend la place d'une tournée au dépôt, et `null` pour une tournée non jugée", () => {
    const over = { status: "over" as const, unknownOrders: 0 };

    const view = deliveryRoundsDayView(
      inputs({ rounds: [round, { ...round, id: "r_2" }], places: new Map([["r_1", over]]) }),
    );

    expect(view.rounds.map((each) => each.place)).toEqual([over, null]);
  });

  it("expose l'horaire prévu en instants ISO, et `null` sans horaire (I10)", () => {
    const planned = PlannedTiming.of({
      departureAt: new Date(3_600_000),
      returnAt: new Date(7_200_000),
      meters: 42_000,
    });
    const view = deliveryRoundsDayView(
      inputs({
        rounds: [
          { ...round, planned },
          { ...round, id: "r_2" },
        ],
      }),
    );
    expect(view.rounds[0]?.planned).toEqual({
      departureAt: new Date(3_600_000).toISOString(),
      returnAt: new Date(7_200_000).toISOString(),
      meters: 42_000,
    });
    expect(view.rounds[1]?.planned).toBeNull();
  });

  it("« à répartir » exclut les annulées et les commandes composées, même ailleurs", () => {
    const view = deliveryRoundsDayView(
      inputs({
        expected: [
          { orderId: "o_1", reference: "A", status: "active" },
          { orderId: "o_2", reference: "B", status: "cancelled" },
          { orderId: "o_3", reference: "C", status: "active" },
        ],
        assigned: new Set(["o_1"]),
      }),
    );

    expect(view.unassigned).toEqual([{ orderId: "o_3", reference: "C" }]);
  });

  it("marque « en vrac » une commande sur stock à répartir, et elle seule", () => {
    const view = deliveryRoundsDayView(
      inputs({
        expected: [
          { orderId: "o_1", reference: "A", status: "active" },
          { orderId: "o_2", reference: "B", status: "active" },
        ],
        loose: new Set(["o_2"]),
      }),
    );

    expect(view.unassigned).toEqual([
      { orderId: "o_1", reference: "A" },
      { orderId: "o_2", reference: "B", loose: true },
    ]);
  });

  it.each([
    ["annulée", { status: "cancelled" as const }, ["cancelled"]],
    ["plus de ce jour", { day: "2030-03-14" }, ["not_this_day"]],
    ["passée en retrait", { delivery: false }, ["not_delivery"]],
    ["en ordre", {}, []],
  ])("signale une commande %s", (_label, change, signals) => {
    const order = {
      orderId: "o_1",
      reference: "A",
      customerLabel: "Maison A",
      status: "active" as const,
      day: DAY,
      delivery: true,
      zoneId: null,
      clientele: null,
      siteId: null,
      ...change,
    };
    const view = deliveryRoundsDayView(
      inputs({ rounds: [round], composed: new Map([["o_1", order]]) }),
    );

    expect(view.rounds[0]?.stops[0]).toEqual({
      stopId: "s_1",
      orderId: "o_1",
      reference: "A",
      position: 1,
      signals,
      orderDay: order.day,
    });
  });

  it("met EN TÊTE de « à répartir » les commandes rapportées, quel que soit leur jour, datées (RL1)", () => {
    const broughtBackAt = new Date("2030-03-10T15:00:00.000Z");
    const view = deliveryRoundsDayView(
      inputs({
        expected: [
          { orderId: "o_1", reference: "A", status: "active" },
          { orderId: "o_2", reference: "B", status: "active" },
        ],
        awaiting: [
          { orderId: "o_9", reference: "Z", status: "active" },
          { orderId: "o_2", reference: "B", status: "active" },
        ],
        broughtBack: new Map([
          ["o_9", broughtBackAt],
          ["o_2", broughtBackAt],
        ]),
      }),
    );

    expect(view.unassigned).toEqual([
      { orderId: "o_9", reference: "Z", broughtBackAt: broughtBackAt.toISOString() },
      { orderId: "o_2", reference: "B", broughtBackAt: broughtBackAt.toISOString() },
      { orderId: "o_1", reference: "A" },
    ]);
  });

  it("une commande rapportée replacée un autre jour n'est pas « plus de ce jour », et porte sa date (RL1)", () => {
    const broughtBackAt = new Date("2030-03-10T15:00:00.000Z");
    const order = {
      orderId: "o_1",
      reference: "A",
      customerLabel: "Maison A",
      status: "active" as const,
      day: "2030-03-10",
      delivery: true,
      zoneId: null,
      clientele: null,
      siteId: null,
    };
    const view = deliveryRoundsDayView(
      inputs({
        rounds: [round],
        composed: new Map([["o_1", order]]),
        broughtBack: new Map([["o_1", broughtBackAt]]),
      }),
    );

    expect(view.rounds[0]?.stops[0]).toMatchObject({
      signals: [],
      orderDay: "2030-03-10",
      broughtBackAt: broughtBackAt.toISOString(),
    });
  });

  it("dit qu'une tournée roule sur un véhicule retiré avant ce jour (C14)", () => {
    const view = deliveryRoundsDayView(
      inputs({
        rounds: [
          { ...round, vehicleRetiredAt: new Date("2030-03-10T10:00:00.000Z") },
          { ...round, id: "r_2", vehicleRetiredAt: new Date("2030-03-12T10:00:00.000Z") },
        ],
      }),
    );

    expect(view.rounds.map((entry) => entry.vehicleRetired)).toEqual([true, false]);
  });

  it("rend le départ d'une tournée partie (lot 4) : l'écran la montre en lecture seule", () => {
    const departedAt = new Date(0);
    const view = deliveryRoundsDayView(
      inputs({ rounds: [round, { ...round, id: "r_2", departedAt }] }),
    );

    expect(view.rounds.map((entry) => entry.departedAt)).toEqual([null, departedAt.toISOString()]);
  });

  it("dit le livreur affecté, nommé par l'annuaire, et s'il a perdu le droit (MT-D2 v2)", () => {
    const view = deliveryRoundsDayView(
      inputs({
        rounds: [
          { ...round, driverStaffId: "staff_paul" },
          { ...round, id: "r_2", driverStaffId: "staff_ancien" },
          { ...round, id: "r_3" },
        ],
        drivers: new Set(["staff_paul"]),
        driverNames: new Map([
          ["staff_paul", "Paul Roux"],
          ["staff_ancien", null],
        ]),
      }),
    );

    expect(view.rounds.map((entry) => entry.driver)).toEqual([
      { staffUserId: "staff_paul", name: "Paul Roux", canDrive: true },
      { staffUserId: "staff_ancien", name: null, canDrive: false },
      null,
    ]);
  });

  it.each([
    ["véhicule restreint, commande d'une autre zone", "z_sud", ["z_nord"], true],
    ["véhicule restreint, commande de sa zone", "z_nord", ["z_nord"], false],
    ["véhicule restreint, commande sans zone", null, ["z_nord"], false],
    ["véhicule partout", "z_sud", null, false],
  ] as const)("hors zone (2026-10-06) — %s", (_label, zoneId, allowed, flagged) => {
    const order = {
      orderId: "o_1",
      reference: "A",
      customerLabel: "Maison A",
      status: "active" as const,
      day: DAY,
      delivery: true,
      zoneId,
      clientele: null,
      siteId: null,
    };
    const view = deliveryRoundsDayView(
      inputs({
        rounds: [round],
        composed: new Map([["o_1", order]]),
        vehicleZones: allowed === null ? new Map() : new Map([["v_1", new Set(allowed)]]),
      }),
    );

    const stop = view.rounds[0]?.stops[0];
    expect(stop?.outOfZone).toBe(flagged ? true : undefined);
    expect(stop?.signals).toEqual([]);
  });
});
