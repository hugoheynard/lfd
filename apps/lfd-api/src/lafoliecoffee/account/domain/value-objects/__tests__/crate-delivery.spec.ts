import {
  InvalidCratePickupSlotError,
  InvalidCratePickupTimeError,
} from "../../errors/crate-delivery-errors.js";
import { crateDeliveryOf } from "../crate-delivery.js";

describe("crateDeliveryOf — la récupération de contenant", () => {
  it.each(["00:00", "07:05", "14:30", "23:59"])("accepte l'heure fixe %s", (pickupTime) => {
    expect(
      crateDeliveryOf({ mode: "fixed", pickupTime, pickupEnd: null, pickupDay: "same_day" }),
    ).toEqual({ mode: "fixed", pickupTime, pickupEnd: null, pickupDay: "same_day" });
  });

  it.each(["24:00", "7:05", "14:60", "14h30", ""])("refuse l'heure %s", (pickupTime) => {
    expect(() =>
      crateDeliveryOf({ mode: "deadline", pickupTime, pickupEnd: null, pickupDay: "next_day" }),
    ).toThrow(InvalidCratePickupTimeError);
  });

  it("accepte un créneau qui finit après son début", () => {
    const slot = {
      mode: "slot",
      pickupTime: "14:00",
      pickupEnd: "16:00",
      pickupDay: "same_day",
    } as const;
    expect(crateDeliveryOf(slot)).toEqual(slot);
  });

  it.each([
    ["sans fin", null],
    ["qui finit à son début", "14:00"],
    ["qui finit avant son début", "09:00"],
  ])("refuse un créneau %s", (_case, pickupEnd) => {
    expect(() =>
      crateDeliveryOf({ mode: "slot", pickupTime: "14:00", pickupEnd, pickupDay: "same_day" }),
    ).toThrow(InvalidCratePickupSlotError);
  });

  it("refuse une fin de créneau illisible", () => {
    expect(() =>
      crateDeliveryOf({
        mode: "slot",
        pickupTime: "14:00",
        pickupEnd: "16h",
        pickupDay: "same_day",
      }),
    ).toThrow(InvalidCratePickupTimeError);
  });

  it("une échéance ou une heure fixe ne garde pas de fin", () => {
    expect(
      crateDeliveryOf({
        mode: "deadline",
        pickupTime: "18:00",
        pickupEnd: "19:00",
        pickupDay: "next_day",
      }),
    ).toEqual({ mode: "deadline", pickupTime: "18:00", pickupEnd: null, pickupDay: "next_day" });
  });

  it("rend une copie, jamais l'objet reçu", () => {
    const crate = {
      mode: "fixed",
      pickupTime: "09:00",
      pickupEnd: null,
      pickupDay: "next_day",
    } as const;
    expect(crateDeliveryOf(crate)).not.toBe(crate);
  });
});
