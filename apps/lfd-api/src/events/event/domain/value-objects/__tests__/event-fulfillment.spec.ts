import { InvalidEventOrderError } from "../../errors/event-order-errors.js";
import { checkedFulfillment } from "../event-fulfillment.js";
import { ADDRESS } from "./order-terms-fixtures.js";

describe("checkedFulfillment", () => {
  it("livraison : l'adresse est rognée, et ses champs obligatoires exigés", () => {
    expect(
      checkedFulfillment({ method: "delivery", address: { ...ADDRESS, ville: "  Tignes " } }),
    ).toEqual({ method: "delivery", address: { ...ADDRESS, ville: "Tignes" } });
    for (const field of ["ligne1", "codePostal", "ville", "pays"] as const) {
      expect(() =>
        checkedFulfillment({ method: "delivery", address: { ...ADDRESS, [field]: " " } }),
      ).toThrow(InvalidEventOrderError);
    }
  });

  it("livraison : une adresse effacée se relit telle quelle", () => {
    const erased = { method: "delivery", address: null, erasedAt: new Date(0) } as const;
    expect(checkedFulfillment(erased)).toEqual(erased);
  });

  it("retrait : refuse un point sans nom", () => {
    expect(() =>
      checkedFulfillment({ method: "pickup", pickupAddressId: "pk_1", pickupName: " " }),
    ).toThrow(InvalidEventOrderError);
  });
});
