import type { DeliveryWindowSource } from "@lfd/contracts";

import { DeliveryZoneOfPostalCodeReader } from "../../../orders/domain/ports/delivery-zone-of-postal-code.reader.js";
import {
  COMMERCIAL_ZONE_WINDOWS,
  type ZoneWindowsOfDay,
  ZoneWindowsReader,
} from "../../../orders/domain/ports/zone-windows.reader.js";
import { DeliveryZoneWindowSourcesReader } from "../../domain/ports/delivery-zone-window-sources.reader.js";
import { ListAdminDeliveryZonesHandler } from "../list-admin-delivery-zones.handler.js";
import { ListPostalCodeWindowSourcesHandler } from "../list-postal-code-window-sources.handler.js";
import { ListPostalCodeWindowSourcesQuery } from "../list-postal-code-window-sources.query.js";
import { FixedZoneTerms, NO_OVERRIDES } from "./delivery-zone-fee.doubles.js";

/**
 * La source des fenêtres que le back-office lit : par code postal pour la
 * fiche client, par zone pour la liste des réglages.
 */

/** Une zone par code postal exact, et la trace des codes demandés. */
class ZoneByPostalCode extends DeliveryZoneOfPostalCodeReader {
  readonly asked: string[] = [];

  constructor(private readonly zones: Readonly<Record<string, string>>) {
    super();
  }

  zoneIdOf(codePostal: string): Promise<string | null> {
    this.asked.push(codePostal);
    return Promise.resolve(this.zones[codePostal] ?? null);
  }
}

/** Les zones générées nommées ; toute autre est commerciale. Trace `zone@jour`. */
class GeneratedZones extends ZoneWindowsReader {
  readonly asked: string[] = [];

  constructor(private readonly generated: readonly string[]) {
    super();
  }

  forZone(zoneId: string, day: string | null): Promise<ZoneWindowsOfDay> {
    this.asked.push(`${zoneId}@${day ?? "-"}`);
    return Promise.resolve(
      this.generated.includes(zoneId)
        ? { source: "generated", slots: [], deadlines: ["06:00"] }
        : COMMERCIAL_ZONE_WINDOWS,
    );
  }
}

class FixedSources extends DeliveryZoneWindowSourcesReader {
  constructor(private readonly sources: Readonly<Record<string, DeliveryWindowSource>>) {
    super();
  }

  all(): Promise<ReadonlyMap<string, DeliveryWindowSource>> {
    return Promise.resolve(new Map(Object.entries(this.sources)));
  }
}

describe("ListPostalCodeWindowSourcesHandler", () => {
  it("rend la source de la zone de chaque code, hors zone compris", async () => {
    const handler = new ListPostalCodeWindowSourcesHandler(
      new ZoneByPostalCode({ "73150": "zone_val", "73000": "zone_chambery" }),
      new GeneratedZones(["zone_val"]),
    );

    const view = await handler.execute(
      new ListPostalCodeWindowSourcesQuery(["73150", "73000", "99999"]),
    );

    expect(view).toEqual([
      { postalCode: "73150", zoneId: "zone_val", source: "generated" },
      { postalCode: "73000", zoneId: "zone_chambery", source: "commercial" },
      { postalCode: "99999", zoneId: null, source: "commercial" },
    ]);
  });

  it("lit chaque code et chaque zone une seule fois, sans jour", async () => {
    const zoneOf = new ZoneByPostalCode({ "73150": "zone_val", "73151": "zone_val" });
    const windows = new GeneratedZones(["zone_val"]);
    const handler = new ListPostalCodeWindowSourcesHandler(zoneOf, windows);

    await handler.execute(new ListPostalCodeWindowSourcesQuery(["73150", "73150", "73151"]));

    expect(zoneOf.asked).toEqual(["73150", "73151"]);
    expect(windows.asked).toEqual(["zone_val@-"]);
  });
});

describe("ListAdminDeliveryZonesHandler", () => {
  const zone = (id: string) => ({
    id,
    label: id,
    postalPrefixes: ["73"],
    fee: { mode: "amount", cents: 0 } as const,
    audienceTerms: NO_OVERRIDES,
  });

  it("porte la source des fenêtres de chaque zone ; une zone non vue est commerciale", async () => {
    const handler = new ListAdminDeliveryZonesHandler(
      new FixedZoneTerms([zone("zone_val"), zone("zone_neuve")]),
      new FixedSources({ zone_val: "generated" }),
    );

    const zones = await handler.execute();

    expect(zones.map((z) => [z.id, z.windowSource])).toEqual([
      ["zone_val", "generated"],
      ["zone_neuve", "commercial"],
    ]);
  });
});
