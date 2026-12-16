import { StockLocation } from "../../domain/entities/stock-location.js";
import {
  ArchivedHostError,
  OnlineAlreadyHostedError,
  StockLocationNameTakenError,
  StockLocationNotActiveError,
} from "../../domain/errors/location-errors.js";
import {
  RenameStockLocationCommand,
  RenameStockLocationHandler,
} from "../rename-stock-location.js";
import { ReopenStockBinCommand, ReopenStockBinHandler } from "../reopen-stock-bin.js";
import {
  ReopenStockLocationCommand,
  ReopenStockLocationHandler,
} from "../reopen-stock-location.js";
import { locationWorld, seededWarehouse } from "./location-doubles.js";

const EMPTY = { holdsStock: false, activeHosted: [], incomingTransfers: [] };

type World = ReturnType<typeof locationWorld>;

const rename = (w: World, id: string, name: string) =>
  new RenameStockLocationHandler(w.locations, w.names, w.journal, w.uow).execute(
    new RenameStockLocationCommand(id, name),
  );
const reopen = (w: World, id: string) =>
  new ReopenStockLocationHandler(w.locations, w.uniqueness, w.names, w.journal, w.uow).execute(
    new ReopenStockLocationCommand(id),
  );
const reopenBin = (w: World, id: string, binId: string) =>
  new ReopenStockBinHandler(w.locations, w.journal, w.uow).execute(
    new ReopenStockBinCommand(id, binId),
  );

function seed(w: World, location: StockLocation, archived = false): StockLocation {
  if (archived) {
    location.archive(EMPTY);
  }
  w.locations.seed(location);
  return location;
}

const shop = (id: string, name = "Boutique Bellecour") =>
  StockLocation.openShop({ id, name, binId: `${id}-gen` });

describe("RenameStockLocationHandler", () => {
  it("renomme, et le journal garde l'ancien nom", async () => {
    const w = locationWorld();
    seededWarehouse(w);
    await rename(w, "w1", " Dépôt de Vénissieux ");
    expect(w.locations.rows.get("w1")?.name).toBe("Dépôt de Vénissieux");
    expect(w.journal.facts).toMatchObject([
      {
        type: "folie_shop_stock_location.renamed",
        subjectId: "w1",
        payload: { from: "Entrepôt de Lyon", to: "Dépôt de Vénissieux" },
      },
    ]);
  });

  it("le même nom n'écrit rien, même si un homonyme existe", async () => {
    const w = locationWorld();
    seed(w, shop("s1"));
    seed(w, shop("s2"));
    await rename(w, "s1", "Boutique Bellecour");
    expect([w.locations.saves, w.journal.facts]).toEqual([0, []]);
  });

  it("refuse le nom d'un autre emplacement en service, pas celui d'un archivé", async () => {
    const w = locationWorld();
    seededWarehouse(w);
    seed(w, shop("s1"));
    seed(w, shop("s2", "Boutique Annecy"), true);
    await expect(rename(w, "w1", "boutique bellecour")).rejects.toBeInstanceOf(
      StockLocationNameTakenError,
    );
    expect(w.locations.saves).toBe(0);
    await rename(w, "w1", "Boutique Annecy");
    expect(w.locations.rows.get("w1")?.name).toBe("Boutique Annecy");
  });

  it("refuse un emplacement archivé", async () => {
    const w = locationWorld();
    seed(w, shop("s1"), true);
    await expect(rename(w, "s1", "Autre")).rejects.toBeInstanceOf(StockLocationNotActiveError);
  });
});

describe("ReopenStockLocationHandler", () => {
  const online = (id: string, host: StockLocation) =>
    StockLocation.openOnline({ id, name: `En ligne ${id}`, host });

  it("rouvre une boutique avec ses adresses, et l'inscrit ; rejoué, ne fait rien", async () => {
    const w = locationWorld();
    seed(w, shop("s1"), true);
    await reopen(w, "s1");
    await reopen(w, "s1");
    expect(w.locations.rows.get("s1")).toMatchObject({
      status: "active",
      bins: [{ code: "GENERAL", status: "active" }],
    });
    expect(w.journal.facts.map(({ type }) => type)).toEqual(["folie_shop_stock_location.reopened"]);
  });

  it("verrouille l'entrepôt hôte avant l'emplacement", async () => {
    const w = locationWorld();
    seed(w, online("o1", seededWarehouse(w)), true);
    await reopen(w, "o1");
    expect(w.locations.held).toEqual(["w1", "o1"]);
  });

  it("refuse tant que l'entrepôt hôte est archivé, et le nomme", async () => {
    const w = locationWorld();
    const host = seededWarehouse(w);
    seed(w, online("o1", host), true);
    seed(w, host, true);
    await expect(reopen(w, "o1")).rejects.toThrow(/Entrepôt de Lyon/);
    await expect(reopen(w, "o1")).rejects.toBeInstanceOf(ArchivedHostError);
    await reopen(w, "w1");
    await reopen(w, "o1");
    expect(w.locations.rows.get("o1")?.status).toBe("active");
  });

  it("refuse un second en-ligne pour le même entrepôt", async () => {
    const w = locationWorld();
    const host = seededWarehouse(w);
    seed(w, online("o1", host), true);
    seed(w, online("o2", host));
    await expect(reopen(w, "o1")).rejects.toBeInstanceOf(OnlineAlreadyHostedError);
    // Celui qui est en service se « rouvre » sans refus : il n'y a rien à faire.
    await reopen(w, "o2");
    expect(w.locations.saves).toBe(0);
  });

  it("refuse un nom repris entre-temps", async () => {
    const w = locationWorld();
    seed(w, shop("s1"), true);
    seed(w, shop("s2"));
    await expect(reopen(w, "s1")).rejects.toBeInstanceOf(StockLocationNameTakenError);
    expect(w.locations.rows.get("s1")?.status).toBe("archived");
  });
});

describe("ReopenStockBinHandler", () => {
  it("rouvre une adresse archivée sous son code, une fois", async () => {
    const w = locationWorld();
    const warehouse = seededWarehouse(w);
    warehouse.addBin("b1", "A-01");
    warehouse.archiveBin("b1", false);
    w.locations.seed(warehouse);
    await reopenBin(w, "w1", "b1");
    await reopenBin(w, "w1", "b1");
    expect(w.locations.rows.get("w1")?.bins).toContainEqual({
      ...{ id: "b1", code: "A-01", founding: false, status: "active" },
    });
    expect(w.journal.facts).toMatchObject([
      { type: "folie_shop_stock_location.bin_reopened", payload: { bin: "A-01" } },
    ]);
  });

  it("refuse l'adresse d'un emplacement archivé : il se rouvre d'abord", async () => {
    const w = locationWorld();
    seed(w, shop("s1"), true);
    await expect(reopenBin(w, "s1", "s1-gen")).rejects.toBeInstanceOf(StockLocationNotActiveError);
  });
});
