import type { DepartingGesture } from "../../../../orders/domain/value-objects/departing-gesture.js";
import { DeliveredBelowGesturesError } from "../../errors/departing-gesture-errors.js";
import {
  departingGesture,
  halfPriceGesture,
} from "../../services/__tests__/departing-gesture.fixture.js";
import { DeliveredCorrection } from "../delivered-correction.js";

/**
 * Les gestes commerciaux d'une correction du livré
 * (`plan-geste-sur-le-bon.md`, § 2.1) : l'agrégat porte l'invariant, et une
 * correction qui ne les dit pas les garde. Instants comparés entre eux.
 */

function recorded(
  id: string,
  quantity: number,
  gestures?: readonly DepartingGesture[],
  live: DeliveredCorrection | null = null,
) {
  return DeliveredCorrection.record(
    {
      id,
      orderId: "ord_1",
      departing: [{ sku: "CRO", quantity }],
      ...(gestures === undefined ? {} : { gestures }),
      reasonCode: "other",
      reason: "Autre — revue",
      recordedByStaffId: "fiche-auteur",
      recordedAt: new Date(1_000),
      proposalId: `prop_${id}`,
    },
    live,
  );
}

describe("DeliveredCorrection — les gestes commerciaux", () => {
  it("les range dans l'ordre de leurs rangs, sur tout le livré", () => {
    const correction = recorded("cor_1", 4, [halfPriceGesture(), departingGesture()]);

    expect(correction.gestures.map((one) => one.rank)).toEqual([1, 2]);
    expect(correction.departing).toEqual([{ sku: "CRO", quantity: 4 }]);
  });

  it("🔴 une correction neuve qui n'en dit rien garde ceux de la vivante", () => {
    const live = recorded("cor_1", 10, [departingGesture(), halfPriceGesture()]);

    const next = recorded("cor_2", 6, undefined, live);

    expect(next.gestures).toEqual([departingGesture(), halfPriceGesture()]);
  });

  it("une liste dit l'état voulu en entier ; vide, elle les retire tous", () => {
    const live = recorded("cor_1", 10, [departingGesture(), halfPriceGesture()]);

    expect(recorded("cor_2", 10, [], live).gestures).toEqual([]);
  });

  it("🔴 un livré ramené sous les gestes gardés est refusé, et l'ancienne correction vit encore", () => {
    const live = recorded("cor_1", 10, [departingGesture(), halfPriceGesture()]);

    expect(() => recorded("cor_2", 3, undefined, live)).toThrow(DeliveredBelowGesturesError);
    expect(live.isLive).toBe(true);
  });

  it("sans correction ni geste : une liste vide", () => {
    expect(recorded("cor_1", 3).gestures).toEqual([]);
  });
});
