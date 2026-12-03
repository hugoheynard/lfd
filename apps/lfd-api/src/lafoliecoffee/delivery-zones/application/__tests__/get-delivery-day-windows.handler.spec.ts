import { DeliveryZoneOfPostalCodeReader } from "../../../orders/domain/ports/delivery-zone-of-postal-code.reader.js";
import { FixedZoneWindows } from "../../../orders/application/services/__tests__/zone-windows.doubles.js";
import { GetDeliveryDayWindowsHandler } from "../get-delivery-day-windows.handler.js";
import { GetDeliveryDayWindowsQuery } from "../get-delivery-day-windows.query.js";

/**
 * Ce que la boutique propose au choix de l'heure (lot Z3) : les deux lectures
 * mêmes que la passation, la zone du code postal puis ses fenêtres du jour.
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

const DAY = "2030-01-07";
const GRID = {
  source: "generated",
  slots: [
    { start: "06:00", end: "07:00" },
    { start: "07:00", end: "08:00" },
  ],
  deadlines: ["06:00", "07:00", "08:00"],
} as const;

describe("GetDeliveryDayWindowsHandler", () => {
  it("zone générée : la grille du jour servi, les deux rendus, pour la zone du code postal", async () => {
    const windows = new FixedZoneWindows(GRID);
    const handler = new GetDeliveryDayWindowsHandler(
      new ZoneByPostalCode({ "73150": "zone_val" }),
      windows,
    );

    const view = await handler.execute(new GetDeliveryDayWindowsQuery("73150", DAY));

    expect(view).toEqual({
      zoneId: "zone_val",
      source: "generated",
      slots: GRID.slots,
      deadlines: GRID.deadlines,
    });
    expect(windows.asked).toEqual([`zone_val@${DAY}`]);
  });

  it("zone commerciale : la source seule, sans fenêtre — l'adresse décide", async () => {
    const handler = new GetDeliveryDayWindowsHandler(
      new ZoneByPostalCode({ "73000": "zone_chambery" }),
      new FixedZoneWindows(),
    );

    await expect(handler.execute(new GetDeliveryDayWindowsQuery("73000", DAY))).resolves.toEqual({
      zoneId: "zone_chambery",
      source: "commercial",
    });
  });

  it("hors zone : commercial sans zone, et la grille n'est pas lue", async () => {
    const windows = new FixedZoneWindows(GRID);
    const handler = new GetDeliveryDayWindowsHandler(new ZoneByPostalCode({}), windows);

    await expect(handler.execute(new GetDeliveryDayWindowsQuery("99999", DAY))).resolves.toEqual({
      zoneId: null,
      source: "commercial",
    });
    expect(windows.asked).toEqual([]);
  });
});
