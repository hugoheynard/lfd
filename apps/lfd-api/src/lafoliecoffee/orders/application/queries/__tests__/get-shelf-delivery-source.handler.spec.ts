import { instantToLocal } from "@lfd/contracts";

import { DepartureSiteReader } from "../../../../../delivery/channels/commerce/index.js";
import { FixedClock } from "../../../../../platform/time/fixed-clock.js";
import type { SiteDaySettings } from "../../../domain/ports/site-day-settings.reader.js";
import {
  FixedSiteDays,
  siteDay,
} from "../../../application/services/__tests__/shelf-circuit-doubles.js";
import { GetShelfDeliverySourceHandler } from "../get-shelf-delivery-source.handler.js";

/**
 * La vitrine d'une livraison sur stock, lue par la saisie (plan de la
 * livraison du jour sur stock, § 7) : le point de départ, nommé par les
 * réglages du site. L'horloge figée n'est comparée qu'à elle-même.
 */

const NOW = new Date();
const DEPOT = "site_depot";

class FixedDeparture extends DepartureSiteReader {
  constructor(private readonly siteId: string | null) {
    super();
  }

  currentSiteId(): Promise<string | null> {
    return Promise.resolve(this.siteId);
  }
}

/** Retient les jours demandés, pour vérifier qu'on lit les réglages d'aujourd'hui. */
class RecordingSiteDays extends FixedSiteDays {
  readonly days: string[] = [];

  override forDay(
    day: string,
    siteIds: readonly string[],
  ): Promise<ReadonlyMap<string, SiteDaySettings>> {
    this.days.push(day);
    return super.forDay(day, siteIds);
  }
}

function handlerOf(
  departure: string | null,
  sites: RecordingSiteDays,
): GetShelfDeliverySourceHandler {
  return new GetShelfDeliverySourceHandler(
    new FixedDeparture(departure),
    sites,
    new FixedClock(NOW),
  );
}

describe("GetShelfDeliverySourceHandler", () => {
  it("nomme le point de départ des tournées, lu aux réglages d'aujourd'hui", async () => {
    const sites = new RecordingSiteDays(new Map([[DEPOT, siteDay({ label: "Dépôt du Centre" })]]));

    const view = await handlerOf(DEPOT, sites).execute();

    expect(view).toEqual({ point: { pickupAddressId: DEPOT, label: "Dépôt du Centre" } });
    expect(sites.days).toEqual([instantToLocal(NOW).day]);
  });

  it("sans point de départ, rend `point: null` sans lire les sites", async () => {
    const sites = new RecordingSiteDays();

    expect(await handlerOf(null, sites).execute()).toEqual({ point: null });
    expect(sites.days).toEqual([]);
  });

  it("un départ que les réglages ne résolvent pas rend `point: null`, jamais un nom inventé", async () => {
    expect(await handlerOf(DEPOT, new RecordingSiteDays()).execute()).toEqual({ point: null });
  });
});
