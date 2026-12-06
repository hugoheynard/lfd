import { InvalidCratePickupTimeError } from "../../errors/crate-delivery-errors.js";
import { crateDeliveryOf } from "../crate-delivery.js";

describe("crateDeliveryOf — la récupération de contenant", () => {
  it.each(["00:00", "07:05", "14:30", "23:59"])("accepte %s", (pickupTime) => {
    expect(crateDeliveryOf({ pickupTime, pickupDay: "same_day" })).toEqual({
      pickupTime,
      pickupDay: "same_day",
    });
  });

  it.each(["24:00", "7:05", "14:60", "14h30", ""])("refuse %s", (pickupTime) => {
    expect(() => crateDeliveryOf({ pickupTime, pickupDay: "next_day" })).toThrow(
      InvalidCratePickupTimeError,
    );
  });

  it("rend une copie, jamais l'objet reçu", () => {
    const crate = { pickupTime: "09:00", pickupDay: "next_day" } as const;
    expect(crateDeliveryOf(crate)).not.toBe(crate);
  });
});
