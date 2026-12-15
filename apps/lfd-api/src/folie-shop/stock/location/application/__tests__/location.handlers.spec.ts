import {
  BinHoldsStockError,
  OnlineAlreadyHostedError,
  StockLocationHostsActiveError,
  StockLocationNotFoundError,
  TransitAlreadyOpenError,
} from "../../domain/errors/location-errors.js";
import { AddStockBinCommand, AddStockBinHandler } from "../add-stock-bin.js";
import { ArchiveStockBinCommand, ArchiveStockBinHandler } from "../archive-stock-bin.js";
import {
  ArchiveStockLocationCommand,
  ArchiveStockLocationHandler,
} from "../archive-stock-location.js";
import { OpenOnlineLocationCommand, OpenOnlineLocationHandler } from "../open-online-location.js";
import {
  OpenPhysicalLocationCommand,
  OpenPhysicalLocationHandler,
} from "../open-physical-location.js";
import { OpenQuarantineCommand, OpenQuarantineHandler } from "../open-quarantine.js";
import { OpenTransitCommand, OpenTransitHandler } from "../open-transit.js";
import { locationWorld, seededWarehouse } from "./location-doubles.js";

type World = ReturnType<typeof locationWorld>;

const openPhysical = (w: World) =>
  new OpenPhysicalLocationHandler(w.locations, w.uow, w.ids, w.intents);
const openOnline = (w: World) =>
  new OpenOnlineLocationHandler(w.locations, w.uniqueness, w.uow, w.ids);
const openQuarantine = (w: World) =>
  new OpenQuarantineHandler(w.locations, w.uow, w.ids, w.intents);
const openTransit = (w: World) => new OpenTransitHandler(w.locations, w.uniqueness, w.uow, w.ids);

describe("OpenPhysicalLocationHandler", () => {
  it("ouvre une boutique avec son adresse GENERAL, et rend son identifiant", async () => {
    const world = locationWorld();
    const id = await openPhysical(world).execute(
      new OpenPhysicalLocationCommand("shop", "Boutique Bellecour", "staff-1", "k1"),
    );
    expect(world.locations.rows.get(id)).toMatchObject({
      kind: "shop",
      name: "Boutique Bellecour",
      bins: [{ code: "GENERAL", founding: true }],
    });
  });

  it("le double clic, même clé d'intention, n'ouvre qu'un emplacement", async () => {
    const world = locationWorld();
    const handler = openPhysical(world);
    const command = new OpenPhysicalLocationCommand("warehouse", "Entrepôt", "staff-1", "k1");
    const first = await handler.execute(command);
    const second = await handler.execute(command);
    expect(second).toBe(first);
    expect(world.locations.rows.size).toBe(1);
  });
});

describe("OpenOnlineLocationHandler", () => {
  it("ouvre l'en-ligne d'un entrepôt", async () => {
    const world = locationWorld();
    seededWarehouse(world);
    const id = await openOnline(world).execute(new OpenOnlineLocationCommand("En ligne", "w1"));
    expect(world.locations.rows.get(id)).toMatchObject({
      kind: "online",
      hostedInId: "w1",
      bins: [],
    });
  });

  it("refuse un second en-ligne actif pour le même entrepôt, sans rien écrire", async () => {
    const world = locationWorld();
    seededWarehouse(world);
    await openOnline(world).execute(new OpenOnlineLocationCommand("En ligne", "w1"));
    const saves = world.locations.saves;
    await expect(
      openOnline(world).execute(new OpenOnlineLocationCommand("Web 2", "w1")),
    ).rejects.toThrow(OnlineAlreadyHostedError);
    expect(world.locations.saves).toBe(saves);
  });

  it("404 sur un hôte inconnu", async () => {
    const world = locationWorld();
    await expect(
      openOnline(world).execute(new OpenOnlineLocationCommand("En ligne", "ghost")),
    ).rejects.toThrow(StockLocationNotFoundError);
  });
});

describe("OpenQuarantineHandler", () => {
  it("ouvre une quarantaine sur son adresse QUARANTAINE", async () => {
    const world = locationWorld();
    seededWarehouse(world);
    const id = await openQuarantine(world).execute(
      new OpenQuarantineCommand("Quarantaine", "w1", "staff-1", "k1"),
    );
    expect(world.locations.rows.get(id)).toMatchObject({
      kind: "quarantine",
      hostedInId: "w1",
      bins: [{ code: "QUARANTAINE", founding: true }],
    });
  });
});

describe("OpenTransitHandler", () => {
  it("ouvre le transit une seule fois", async () => {
    const world = locationWorld();
    await openTransit(world).execute(new OpenTransitCommand("Transit"));
    await expect(openTransit(world).execute(new OpenTransitCommand("Transit"))).rejects.toThrow(
      TransitAlreadyOpenError,
    );
    expect(world.locations.rows.size).toBe(1);
  });
});

describe("Les adresses", () => {
  it("ajoute une adresse et rend son identifiant", async () => {
    const world = locationWorld();
    seededWarehouse(world);
    const binId = await new AddStockBinHandler(world.locations, world.uow, world.ids).execute(
      new AddStockBinCommand("w1", "a-03-2"),
    );
    expect(world.locations.rows.get("w1")?.bins).toContainEqual({
      id: binId,
      code: "A-03-2",
      founding: false,
      status: "active",
    });
  });

  it("refuse d'archiver une adresse qui porte des pièces, sans rien écrire", async () => {
    const world = locationWorld();
    const warehouse = seededWarehouse(world);
    warehouse.addBin("b2", "A-1");
    world.locations.seed(warehouse);
    world.occupancy.stockedBins.add("b2");
    const handler = new ArchiveStockBinHandler(world.locations, world.occupancy, world.uow);
    await expect(handler.execute(new ArchiveStockBinCommand("w1", "b2"))).rejects.toThrow(
      BinHoldsStockError,
    );
    expect(world.locations.saves).toBe(0);
  });

  it("archiver une adresse archivée n'écrit rien", async () => {
    const world = locationWorld();
    const warehouse = seededWarehouse(world);
    warehouse.addBin("b2", "A-1");
    warehouse.archiveBin("b2", false);
    world.locations.seed(warehouse);
    await new ArchiveStockBinHandler(world.locations, world.occupancy, world.uow).execute(
      new ArchiveStockBinCommand("w1", "b2"),
    );
    expect(world.locations.saves).toBe(0);
  });
});

describe("ArchiveStockLocationHandler", () => {
  it("refuse un entrepôt qui héberge encore un en-ligne actif, en le nommant", async () => {
    const world = locationWorld();
    seededWarehouse(world);
    await openOnline(world).execute(new OpenOnlineLocationCommand("En ligne", "w1"));
    const handler = new ArchiveStockLocationHandler(world.locations, world.occupancy, world.uow);
    await expect(handler.execute(new ArchiveStockLocationCommand("w1"))).rejects.toThrow(
      StockLocationHostsActiveError,
    );
  });

  it("refuse un emplacement où des transferts sont attendus, en les nommant", async () => {
    const world = locationWorld();
    seededWarehouse(world);
    world.occupancy.transfersTo.set("w1", ["TR-2000-0001"]);
    await expect(
      new ArchiveStockLocationHandler(world.locations, world.occupancy, world.uow).execute(
        new ArchiveStockLocationCommand("w1"),
      ),
    ).rejects.toThrow(/TR-2000-0001/u);
  });

  it("archive un emplacement vide", async () => {
    const world = locationWorld();
    seededWarehouse(world);
    await new ArchiveStockLocationHandler(world.locations, world.occupancy, world.uow).execute(
      new ArchiveStockLocationCommand("w1"),
    );
    expect(world.locations.rows.get("w1")?.status).toBe("archived");
  });
});
