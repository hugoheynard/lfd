import { instantToLocal } from "@lfd/contracts";

import { FixedClock } from "../../../../../platform/time/fixed-clock.js";
import {
  FixedShelfStock,
  FixedSiteDays,
} from "../../../application/services/__tests__/shelf-circuit-doubles.js";
import { FixedImmediateWithoutStock } from "../../../../resupply/application/__tests__/counter-settings-doubles.js";
import { GetStaffShelfStockHandler } from "../get-staff-shelf-stock.handler.js";
import { GetStaffShelfStockQuery } from "../get-staff-shelf-stock.query.js";
import { PickupAddressNotFoundError } from "../../../../pickup-addresses/domain/pickup-errors.js";

/**
 * Le reste du jour à une vitrine, lu par la saisie de l'équipe (plan de la
 * livraison du jour sur stock, § 7) : le calcul de la passation, pour
 * aujourd'hui. L'horloge figée n'est comparée qu'à elle-même.
 */

const NOW = new Date();
const TODAY = instantToLocal(NOW).day;
const SITE = "site_village";
const SITES = new FixedSiteDays(
  new Map([
    [
      SITE,
      {
        label: "Village",
        supply: "transfer",
        transferMode: "integrated",
        counterSetupMinutes: 0,
        gps: null,
        proPickup: null,
        publicRules: [],
        publicClosures: [],
      },
    ],
  ]),
);

const croissant = {
  sku: "CRO-1",
  label: "Croissant",
  saleUnit: "piece",
  receivedQuantity: 12,
  estimatedStock: 9,
} as const;

describe("GetStaffShelfStockHandler", () => {
  it("rend le reste d'aujourd'hui à la vitrine, lu par le calcul de la passation", async () => {
    const stock = new FixedShelfStock()
      .set(TODAY, SITE, [croissant])
      .set("hier", SITE, [{ ...croissant, estimatedStock: 1 }]);

    const view = await new GetStaffShelfStockHandler(
      stock,
      new FixedClock(NOW),
      new FixedImmediateWithoutStock(),
      SITES,
    ).execute(new GetStaffShelfStockQuery(SITE));

    expect(view).toEqual({ stock: [croissant], immediateWithoutStock: false });
    expect(stock.read).toEqual([`${TODAY}:${SITE}`]);
  });

  it("une vitrine sans reçu rend un reste vide, jamais un stock inventé", async () => {
    const view = await new GetStaffShelfStockHandler(
      new FixedShelfStock(),
      new FixedClock(NOW),
      new FixedImmediateWithoutStock(),
      SITES,
    ).execute(new GetStaffShelfStockQuery(SITE));

    expect(view).toEqual({ stock: [], immediateWithoutStock: false });
  });

  it("sert le réglage « vendre sans le stock reçu » du point demandé", async () => {
    const view = await new GetStaffShelfStockHandler(
      new FixedShelfStock(),
      new FixedClock(NOW),
      new FixedImmediateWithoutStock([SITE]),
      SITES,
    ).execute(new GetStaffShelfStockQuery(SITE));

    expect(view.immediateWithoutStock).toBe(true);
  });

  it("un point inconnu se refuse : un reste vide dirait « rien reçu »", async () => {
    const handler = new GetStaffShelfStockHandler(
      new FixedShelfStock(),
      new FixedClock(NOW),
      new FixedImmediateWithoutStock(),
      SITES,
    );

    await expect(handler.execute(new GetStaffShelfStockQuery("inconnu"))).rejects.toThrow(
      PickupAddressNotFoundError,
    );
  });
});
