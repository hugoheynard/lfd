import { HeldStockReader } from "../../../availability/domain/ports/held-stock.reader.js";
import { InMemoryVirtualKits } from "../../../channels/__tests__/in-memory-virtual-kits.js";
import type { StockOnHand } from "../../../channels/stock-on-hand.reader.js";
import {
  PreorderReader,
  type OpenPreorderQuota,
  type PreorderPlacesLeft,
} from "../../../preorder/domain/ports/preorder.reader.js";
import { statementWorld } from "../../../surplus/application/__tests__/statement-doubles.js";
import { WebSource, type WebSourceSettings } from "../../domain/entities/web-source.js";
import { WebSourceRepository } from "../../domain/ports/web-source.repository.js";
import { ConfigureWebSourceCommand, ConfigureWebSourceHandler } from "../configure-web-source.js";
import { OfferedStock } from "../offered-stock.js";
import { SettableSources } from "./fulfillment-doubles.js";

class HeldPieces extends HeldStockReader {
  readonly rows: StockOnHand[] = [];

  put(locationId: string, sku: string, onHand: number, reserved = 0): void {
    this.rows.push({
      ...{ sku, locationId, locationName: locationId, locationKind: "shop" },
      ...{ onHand, reserved, available: onHand - reserved, computed: false },
    });
  }

  of(skus: readonly string[]): Promise<ReadonlyMap<string, readonly StockOnHand[]>> {
    return Promise.resolve(
      new Map(skus.map((sku) => [sku, this.rows.filter((row) => row.sku === sku)])),
    );
  }

  at(): Promise<readonly StockOnHand[]> {
    return Promise.resolve([]);
  }
}

class PlacesLeft extends PreorderReader {
  readonly rows: PreorderPlacesLeft[] = [];

  placesLeft(): Promise<readonly PreorderPlacesLeft[]> {
    return Promise.resolve(this.rows);
  }
  open(): Promise<readonly OpenPreorderQuota[]> {
    return Promise.resolve([]);
  }
  due(): Promise<readonly []> {
    return Promise.resolve([]);
  }
}

function world() {
  const [sources, held, kits, places] = [
    new SettableSources(),
    new HeldPieces(),
    new InMemoryVirtualKits(),
    new PlacesLeft(),
  ];
  sources.online();
  sources.shop("s", 2);
  const reader = new OfferedStock(sources, held, kits, places);
  const offered = async (sku: string) =>
    (await reader.availableOf([sku]))
      .get(sku)
      ?.map(({ source, available, preorderable }) => [...[source.id, available, preorderable]]);
  return { sources, held, kits, places, reader, offered };
}

describe("OfferedStock — ce que chaque source offre au web", () => {
  it("retire le réservé et la sécurité, et ne descend jamais sous zéro", async () => {
    const { held, offered, places } = world();
    held.put("o", "TEE", 5, 2);
    held.put("s", "TEE", 1);
    held.put("s", "CAP", 6, 1);
    places.rows.push({ locationId: "o", sku: "TEE", left: 4 });
    expect(await offered("TEE")).toEqual([
      ["o", 3, 4],
      ["s", 0, null],
    ]);
    expect(await offered("CAP")).toEqual([
      ["o", 0, null],
      ["s", 3, null],
    ]);
  });

  it("un kit se compte après la sécurité de chaque composant, et ne se précommande pas", async () => {
    const { held, kits, offered, places } = world();
    kits.declare("BOX", { TEE: 2, CAP: 1 });
    held.put("s", "TEE", 7);
    held.put("s", "CAP", 9);
    places.rows.push({ locationId: "o", sku: "BOX", left: 4 });
    // (7 − 2) ÷ 2 = 2 : sans retirer la sécurité d'abord, on en vendrait 3.
    expect(await offered("BOX")).toEqual([
      ["o", 0, null],
      ["s", 2, null],
    ]);
  });

  it("ne dit pas la sécurité à la boutique en ligne, et répond à chaque SKU demandé", async () => {
    const { reader } = world();
    const found = await reader.availableOf(["TEE", "TEE", "INCONNU"]);
    expect([...found.keys()]).toEqual(["TEE", "INCONNU"]);
    expect(found.get("TEE")?.[1]?.source).toEqual({
      ...{ id: "s", name: "Boutique s", kind: "shop", pickup: true, shipping: true },
    });
  });
});

class InMemoryWebSources extends WebSourceRepository {
  readonly rows = new Map<string, WebSourceSettings>();

  load(locationId: string): Promise<WebSource> {
    const row = this.rows.get(locationId);
    return Promise.resolve(
      row === undefined ? WebSource.closed(locationId) : WebSource.rehydrate(locationId, row),
    );
  }

  save(source: WebSource): Promise<void> {
    this.rows.set(source.locationId, source.settings);
    return Promise.resolve();
  }
}

describe("Régler une boutique pour le web", () => {
  it("écrit et inscrit le réglage une fois", async () => {
    const { locations, journal, uow } = statementWorld();
    const sources = new InMemoryWebSources();
    const handler = new ConfigureWebSourceHandler(sources, locations, journal, uow);
    const settings = { pickup: true, shipping: false, priority: 3, safetyStock: 1 };
    await handler.execute(new ConfigureWebSourceCommand("s", settings));
    await handler.execute(new ConfigureWebSourceCommand("s", settings));
    expect(sources.rows.get("s")).toEqual(settings);
    expect(journal.facts).toMatchObject([
      {
        type: "folie_shop_stock.web_source_set",
        payload: { webPickup: true, webShipping: false, webPriority: 3, safetyStock: 1 },
      },
    ]);
  });
});
