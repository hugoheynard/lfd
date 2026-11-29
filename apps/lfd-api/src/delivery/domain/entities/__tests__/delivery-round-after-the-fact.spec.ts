import type { DeliveryStopOrderState } from "@lfd/contracts";

import { DeliveryRound } from "../delivery-round.js";
import { DeliveryRoundReturnedError } from "../../errors/delivery-doorstep-errors.js";
import { TransferStopNotAnOrderError } from "../../errors/delivery-round-errors.js";
import {
  StopAlreadyResolvedError,
  StopOrderAlreadyHandedOverError,
  StopOrderCancelledError,
  StopOrderNotCancelledError,
  StopOrderNotHandedOverError,
  StopRoundNeverDepartedError,
  StopToResolveNotFoundError,
} from "../../errors/delivery-stop-adjustment-errors.js";

/**
 * « Constater l'arrêt » (`plan-pointage-avant-facture.md`, § 13.2, § 18) : la
 * seule exception à I8 — une tournée partie, rentrée ou non, laisse clore un
 * arrêt resté ouvert ; une tournée jamais partie refuse. Les autres gestes
 * de la porte refusent toujours une tournée rentrée. Instants comparés entre
 * eux seulement, jamais à l'horloge.
 */
const DEPARTED = new Date(1_000);
const CLOSED = new Date(2_000);
const RETURNED = new Date(9_000);
const RESOLVED = new Date(20_000);
const STAFF = { staffUserId: "staff_admin", name: "Admin" };

const OPEN: { readonly state: DeliveryStopOrderState; readonly reference: string } = {
  state: "open",
  reference: "ORD-1",
};

function round(departedAt: Date | null): DeliveryRound {
  return DeliveryRound.restore({
    id: "r_1",
    serviceDay: "2030-03-12",
    vehicleName: "Kangoo",
    vehicleId: "v_1",
    passage: 1,
    version: 3,
    departedAt,
    driverStaffId: "staff_paul",
    createdAt: new Date(0),
    updatedAt: new Date(0),
    stops: [
      { kind: "order", id: "s_1", orderId: "o_1", position: 1, closedAt: null },
      { kind: "order", id: "s_2", orderId: "o_2", position: 2, closedAt: null },
      { kind: "order", id: "s_3", orderId: "o_3", position: 3, closedAt: CLOSED },
      { kind: "transfer", id: "s_t", transferId: "t_1", position: 3, closedAt: null },
    ],
  });
}

function returned(): DeliveryRound {
  const back = round(DEPARTED);
  back.returnToDepot(RETURNED, STAFF);
  return back;
}

function closedAtOf(target: DeliveryRound, stopId: string): Date | null | undefined {
  return target.toSnapshot().stops.find((stop) => stop.id === stopId)?.closedAt;
}

describe("DeliveryRound.resolveAfterTheFact", () => {
  it("🔴 une tournée RENTRÉE admet le geste : l'arrêt se clôt, la tournée reste rentrée", () => {
    const back = returned();

    const resolved = back.resolveAfterTheFact("s_1", "handed_over", OPEN, RESOLVED);

    expect(resolved.shipment.orderId).toBe("o_1");
    expect(resolved.shipment.rank).toBe(1);
    expect(resolved.departedAt).toBe(DEPARTED);
    expect(closedAtOf(back, "s_1")).toBe(RESOLVED);
    expect(back.returnedAt).toBe(RETURNED);
    expect(back.liveStops.map((stop) => stop.id)).toEqual(["s_2", "s_t"]);
    expect(back.version).toBe(4);
  });

  it("une tournée partie et encore en route l'admet aussi", () => {
    const onTheRoad = round(DEPARTED);

    onTheRoad.resolveAfterTheFact("s_2", "brought_back", OPEN, RESOLVED);

    expect(closedAtOf(onTheRoad, "s_2")).toBe(RESOLVED);
    expect(onTheRoad.returnedAt).toBeNull();
  });

  it("I8 tient pour tous les autres gestes : clore à la porte sur une tournée rentrée refuse", () => {
    expect(() => returned().closeStop("s_1", RESOLVED)).toThrow(DeliveryRoundReturnedError);
  });

  it("🔴 refuse une tournée jamais partie : l'arrêt se retire au dépôt", () => {
    const atDepot = round(null);

    const refusal = () => atDepot.resolveAfterTheFact("s_1", "handed_over", OPEN, RESOLVED);

    expect(refusal).toThrow(StopRoundNeverDepartedError);
    expect(refusal).toThrow(/Retirez l'arrêt de la tournée/u);
    expect(closedAtOf(atDepot, "s_1")).toBeNull();
  });

  it("🔴 refuse un arrêt déjà clos, sans rien réécrire", () => {
    const back = returned();

    expect(() => back.resolveAfterTheFact("s_3", "already_handed_over", OPEN, RESOLVED)).toThrow(
      StopAlreadyResolvedError,
    );
    expect(closedAtOf(back, "s_3")).toBe(CLOSED);
  });

  it("refuse un arrêt inconnu, et un arrêt de transfert", () => {
    const back = returned();

    expect(() => back.resolveAfterTheFact("s_x", "handed_over", OPEN, RESOLVED)).toThrow(
      StopToResolveNotFoundError,
    );
    expect(() => back.resolveAfterTheFact("s_t", "handed_over", OPEN, RESOLVED)).toThrow(
      TransferStopNotAnOrderError,
    );
  });

  it("une commande annulée refuse toute autre issue que « commande annulée », et dit laquelle choisir", () => {
    const cancelled = { state: "cancelled", reference: "ORD-1" } as const;

    for (const outcome of ["handed_over", "already_handed_over", "brought_back"] as const) {
      const refusal = () => returned().resolveAfterTheFact("s_1", outcome, cancelled, RESOLVED);
      expect(refusal).toThrow(StopOrderCancelledError);
      expect(refusal).toThrow(/Choisissez « commande annulée »/u);
    }
  });

  it("🔴 « commande annulée » sur une tournée rentrée : l'arrêt se clôt, la tournée reste rentrée", () => {
    const back = returned();

    back.resolveAfterTheFact(
      "s_1",
      "order_cancelled",
      { state: "cancelled", reference: "ORD-1" },
      RESOLVED,
    );

    expect(closedAtOf(back, "s_1")).toBe(RESOLVED);
    expect(back.returnedAt).toBe(RETURNED);
  });

  it("« commande annulée » refuse une commande qui ne l'est pas, retirée ou à remettre", () => {
    for (const state of ["open", "handed_over"] as const) {
      const back = returned();
      expect(() =>
        back.resolveAfterTheFact("s_1", "order_cancelled", { state, reference: "ORD-1" }, RESOLVED),
      ).toThrow(StopOrderNotCancelledError);
      expect(closedAtOf(back, "s_1")).toBeNull();
    }
  });

  it("« déjà remise » exige une commande retirée ; remise et rapportée, une commande qui ne l'est pas", () => {
    const handedOver = { state: "handed_over", reference: "ORD-1" } as const;

    expect(() =>
      returned().resolveAfterTheFact("s_1", "already_handed_over", OPEN, RESOLVED),
    ).toThrow(StopOrderNotHandedOverError);
    expect(() =>
      returned().resolveAfterTheFact("s_1", "handed_over", handedOver, RESOLVED),
    ).toThrow(StopOrderAlreadyHandedOverError);
    expect(() =>
      returned().resolveAfterTheFact("s_1", "brought_back", handedOver, RESOLVED),
    ).toThrow(StopOrderAlreadyHandedOverError);

    const back = returned();
    back.resolveAfterTheFact("s_1", "already_handed_over", handedOver, RESOLVED);
    expect(closedAtOf(back, "s_1")).toBe(RESOLVED);
  });

  it("un refus ne touche à rien : ni l'arrêt, ni la version", () => {
    const back = returned();
    const version = back.version;

    expect(() => back.resolveAfterTheFact("s_1", "already_handed_over", OPEN, RESOLVED)).toThrow();

    expect(closedAtOf(back, "s_1")).toBeNull();
    expect(back.version).toBe(version);
  });

  it("resolvableOrderOf rend la commande, avec les mêmes refus que le geste", () => {
    expect(returned().resolvableOrderOf("s_2")).toBe("o_2");
    expect(() => round(null).resolvableOrderOf("s_1")).toThrow(StopRoundNeverDepartedError);
    expect(() => returned().resolvableOrderOf("s_3")).toThrow(StopAlreadyResolvedError);
  });
});
