import type { PickupAddressView } from "@lfd/contracts";

import { PickupAddressRepository } from "../../domain/pickup-address.repository.js";
import { SiteEventPickupPoints } from "../site-event-pickup-points.js";

function point(label: string): PickupAddressView {
  return {
    id: "pt_1",
    label,
    ligne1: "1 rue du Four",
    ligne2: "",
    codePostal: "75001",
    ville: "Paris",
    pays: "France",
    discounts: { b2b: null, b2c: null, b2bPending: null },
    opening: { publicOpening: null, proPickup: null },
  };
}

class OnePoint extends PickupAddressRepository {
  constructor(private readonly known: PickupAddressView | null) {
    super();
  }

  list(): Promise<readonly PickupAddressView[]> {
    return Promise.resolve(this.known === null ? [] : [this.known]);
  }

  resolve(): Promise<PickupAddressView | null> {
    return Promise.resolve(this.known);
  }
}

describe("SiteEventPickupPoints", () => {
  it("nomme le point par son libellé", async () => {
    expect(await new SiteEventPickupPoints(new OnePoint(point(" Labo "))).nameOf("pt_1")).toBe(
      "Labo",
    );
  });

  it("nomme par sa ville un point sans libellé, comme l'écran", async () => {
    expect(await new SiteEventPickupPoints(new OnePoint(point(" "))).nameOf("pt_1")).toBe("Paris");
  });

  it("rend null pour un point qui n'est plus proposé", async () => {
    expect(await new SiteEventPickupPoints(new OnePoint(null)).nameOf("pt_1")).toBeNull();
  });
});
