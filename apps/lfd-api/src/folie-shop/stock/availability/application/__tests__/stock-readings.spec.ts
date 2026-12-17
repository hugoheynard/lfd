import { IncomingSupplyReader } from "../../../../purchasing/channels/index.js";
import type { IncomingStock } from "../../../channels/incoming-stock.reader.js";
import { StockOnHandReader, type StockOnHand } from "../../../channels/stock-on-hand.reader.js";
import { StockLocation } from "../../../location/domain/entities/stock-location.js";
import { StockLocationNotFoundError } from "../../../location/domain/errors/location-errors.js";
import { InMemoryStockLocations } from "../../../location/application/__tests__/location-doubles.js";
import { LocationStockReader } from "../../domain/ports/location-stock.reader.js";
import { TransfersInTransit } from "../../domain/ports/transfers-in-transit.js";
import { AssembledIncomingStock } from "../assembled-incoming-stock.js";
import { GetItemStockHandler, GetItemStockQuery } from "../get-item-stock.js";
import { GetLocationStockHandler, GetLocationStockQuery } from "../get-location-stock.js";
import { ListIncomingStockHandler, ListIncomingStockQuery } from "../list-incoming-stock.js";
import { InMemoryBinStock } from "./availability-doubles.js";
import { KnownArticles } from "../../../../catalogue/channels/__tests__/known-articles.js";
import { UnknownArticleError } from "../../../shared/domain/unknown-article.error.js";

const onHand = (sku: string, locationId: string, quantity: number): StockOnHand => ({
  sku,
  locationId,
  locationName: locationId,
  locationKind: "warehouse",
  onHand: quantity,
  reserved: 0,
  available: quantity,
  computed: false,
});

class OnHandRows extends StockOnHandReader {
  constructor(private readonly rows: readonly StockOnHand[]) {
    super();
  }

  onHandOf(skus: readonly string[]): Promise<ReadonlyMap<string, readonly StockOnHand[]>> {
    const found = new Map<string, StockOnHand[]>();
    for (const row of this.rows.filter((candidate) => skus.includes(candidate.sku))) {
      found.set(row.sku, [...(found.get(row.sku) ?? []), row]);
    }
    return Promise.resolve(found);
  }
}

class LocationRows extends LocationStockReader {
  constructor(private readonly rows: readonly StockOnHand[]) {
    super();
  }

  at(locationId: string): Promise<readonly StockOnHand[]> {
    return Promise.resolve(this.rows.filter((row) => row.locationId === locationId));
  }
}

const shipment = (id: string, reference: string) => ({ kind: "shipment", id, reference }) as const;
const transfer = (id: string, reference: string) => ({ kind: "transfer", id, reference }) as const;

class Supply extends IncomingSupplyReader {
  calls = 0;

  constructor(private readonly rows: readonly IncomingStock[] = []) {
    super();
  }

  incomingOf(skus: readonly string[]) {
    this.calls += 1;
    const bySku = new Map<
      string,
      {
        sku: string;
        warehouseId: string;
        pieces: number;
        expectedOn: string;
        source: ReturnType<typeof shipment>;
      }[]
    >();
    for (const { locationId, source, ...row } of this.rows.filter((r) => skus.includes(r.sku))) {
      bySku.set(row.sku, [
        ...(bySku.get(row.sku) ?? []),
        { ...row, warehouseId: locationId, source: shipment(source.id, source.reference) },
      ]);
    }
    return Promise.resolve(bySku);
  }
}

class InTransit extends TransfersInTransit {
  calls = 0;

  constructor(private readonly rows: readonly IncomingStock[] = []) {
    super();
  }

  carrying(skus: readonly string[]): Promise<readonly IncomingStock[]> {
    this.calls += 1;
    return Promise.resolve(this.rows.filter((row) => skus.includes(row.sku)));
  }
}

const bought = (reference: string, expectedOn: string, pieces: number, locationId = "w") => ({
  sku: "TEE",
  locationId,
  pieces,
  expectedOn,
  source: shipment(reference, reference),
});
const carried = (reference: string, expectedOn: string, pieces: number, locationId = "s") => ({
  sku: "TEE",
  locationId,
  pieces,
  expectedOn,
  source: transfer(reference, reference),
});

describe("AssembledIncomingStock — l'à venir", () => {
  const assemble = async (supply: readonly IncomingStock[], transit: readonly IncomingStock[]) =>
    (
      await new AssembledIncomingStock(new Supply(supply), new InTransit(transit)).incomingOf([
        "TEE",
      ])
    )
      .get("TEE")
      ?.map(({ source, pieces }) => [source.reference, pieces]);

  it("un lot vide ne lit rien : ni les achats, ni les transferts", async () => {
    const supply = new Supply([bought("C-1", "2000-01-10", 4)]);
    const transit = new InTransit();
    const incoming = await new AssembledIncomingStock(supply, transit).incomingOf([]);
    expect(incoming.size).toBe(0);
    expect([supply.calls, transit.calls]).toEqual([0, 0]);
  });

  it("deux lectures, quel que soit le nombre de SKU", async () => {
    const supply = new Supply();
    const transit = new InTransit();
    await new AssembledIncomingStock(supply, transit).incomingOf(["TEE", "CAP", "MUG"]);
    expect([supply.calls, transit.calls]).toEqual([1, 1]);
  });

  // Les bouts d'un même SKU à cheval sur plusieurs transferts restent séparés,
  // chacun à sa date : on ne les somme pas.
  it("garde chaque transfert en route avec sa date, sans les sommer", async () => {
    const rows = await assemble(
      [],
      [carried("TR-2", "2000-01-20", 2), carried("TR-1", "2000-01-10", 3)],
    );
    expect(rows).toEqual([
      ["TR-1", 3],
      ["TR-2", 2],
    ]);
  });

  it("à jour égal, départage par la référence, quelle que soit la source qui l'a lue en premier", async () => {
    const same = "2000-02-01";
    const expected = [
      ["TR-9", 1],
      ["ZZ-1", 2],
    ];
    expect(await assemble([bought("ZZ-1", same, 2)], [carried("TR-9", same, 1)])).toEqual(expected);
    expect(await assemble([bought("TR-9", same, 1)], [carried("ZZ-1", same, 2)])).toEqual(expected);
  });

  it("classe les jours à cheval sur un mois ou une année comme le calendrier", async () => {
    const rows = await assemble(
      [bought("C-3", "2001-01-02", 1), bought("C-1", "2000-12-31", 1)],
      [carried("TR-2", "2000-02-01", 1), carried("TR-1", "2000-01-31", 1)],
    );
    expect(rows?.map(([reference]) => reference)).toEqual(["TR-1", "TR-2", "C-1", "C-3"]);
  });

  it("une arrivée passée reste annoncée : le retard se lit, il ne retire rien", async () => {
    const rows = await assemble([], [carried("TR-1", "1999-12-31", 3)]);
    expect(rows).toEqual([["TR-1", 3]]);
  });

  it("n'annonce pas un SKU qu'aucun achat ni transfert n'attend", async () => {
    const incoming = await new AssembledIncomingStock(
      new Supply([bought("C-1", "2000-01-10", 4)]),
      new InTransit(),
    ).incomingOf(["TEE", "CAP"]);
    expect([...incoming.keys()]).toEqual(["TEE"]);
  });

  it("la liste à plat garde, SKU par SKU, l'arrivée la plus proche d'abord", async () => {
    const flat = await new ListIncomingStockHandler(
      new AssembledIncomingStock(
        new Supply([bought("C-2", "2000-03-01", 1)]),
        new InTransit([carried("TR-1", "2000-01-10", 1)]),
      ),
      new KnownArticles(),
    ).execute(new ListIncomingStockQuery(["TEE"]));
    expect(flat.map((row) => row.source.reference)).toEqual(["TR-1", "C-2"]);
  });
});

describe("GetItemStockHandler — un SKU sans stock", () => {
  const empty = (sku: string) =>
    new GetItemStockHandler(
      new OnHandRows([]),
      new InMemoryBinStock(),
      new AssembledIncomingStock(new Supply(), new InTransit()),
      new KnownArticles("TEE"),
    ).execute(new GetItemStockQuery(sku));

  it("un article du catalogue rend des listes vides : un solde absent vaut zéro", async () => {
    expect(await empty("TEE")).toMatchObject({ sku: "TEE", locations: [], incoming: [] });
  });

  it("un SKU que ni le catalogue ni le stock ne connaissent se refuse", async () => {
    await expect(empty("INCONNU")).rejects.toThrow(UnknownArticleError);
  });

  it("ne mêle pas les adresses d'un autre SKU posé au même emplacement", async () => {
    const bins = new InMemoryBinStock();
    bins.levels.push(
      { sku: "TEE", locationId: "w", binId: "b1", binCode: "A-1", quantity: 2 },
      { sku: "CAP", locationId: "w", binId: "b2", binCode: "B-1", quantity: 9 },
    );
    const view = await new GetItemStockHandler(
      new OnHandRows([onHand("TEE", "w", 2)]),
      bins,
      new AssembledIncomingStock(new Supply(), new InTransit([carried("TR-1", "2000-01-10", 1)])),
      new KnownArticles(),
    ).execute(new GetItemStockQuery("TEE"));
    expect(view.locations).toHaveLength(1);
    expect(view.locations[0]?.bins).toEqual([{ binId: "b1", binCode: "A-1", quantity: 2 }]);
    expect(view.incoming.map((row) => row.source.reference)).toEqual(["TR-1"]);
  });
});

describe("GetLocationStockHandler — le mur entre emplacements", () => {
  function locations() {
    const stored = new InMemoryStockLocations();
    const warehouse = StockLocation.openWarehouse({ id: "w", name: "Entrepôt", binId: "g" });
    stored.seed(warehouse);
    stored.seed(StockLocation.openOnline({ id: "o", name: "En ligne", host: warehouse }));
    return stored;
  }

  // L'en-ligne partage les étagères de son entrepôt : la même adresse porte deux
  // lignes, et chaque emplacement ne doit lire que la sienne.
  it("rend à l'en-ligne ses pièces, pas celles de l'entrepôt qui partage son étagère", async () => {
    const bins = new InMemoryBinStock();
    bins.levels.push(
      { sku: "TEE", locationId: "w", binId: "b", binCode: "A-1", quantity: 7 },
      { sku: "TEE", locationId: "o", binId: "b", binCode: "A-1", quantity: 2 },
    );
    const rows = [onHand("TEE", "w", 7), onHand("TEE", "o", 2)];
    const view = await new GetLocationStockHandler(
      locations(),
      new LocationRows(rows),
      bins,
      new KnownArticles(),
    ).execute(new GetLocationStockQuery("o"));
    expect(view.map((stock) => [stock.locationId, stock.onHand])).toEqual([["o", 2]]);
    expect(view[0]?.bins).toEqual([{ binId: "b", binCode: "A-1", quantity: 2 }]);
    expect(bins.asked).toEqual([{ locationIds: ["o"] }]);
  });

  it("refuse un emplacement inconnu avant de lire le stock", async () => {
    const bins = new InMemoryBinStock();
    await expect(
      new GetLocationStockHandler(
        locations(),
        new LocationRows([]),
        bins,
        new KnownArticles(),
      ).execute(new GetLocationStockQuery("nope")),
    ).rejects.toBeInstanceOf(StockLocationNotFoundError);
    expect(bins.asked).toEqual([]);
  });

  it("un emplacement sans pièce rend une liste vide", async () => {
    const view = await new GetLocationStockHandler(
      locations(),
      new LocationRows([]),
      new InMemoryBinStock(),
      new KnownArticles(),
    ).execute(new GetLocationStockQuery("w"));
    expect(view).toEqual([]);
  });
});
