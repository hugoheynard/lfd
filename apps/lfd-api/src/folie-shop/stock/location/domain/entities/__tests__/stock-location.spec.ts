import {
  BinCodeTakenError,
  BinHoldsStockError,
  BinsNotAllowedError,
  FoundingBinArchiveError,
  InvalidHostError,
  InvalidStockLocationNameError,
  StockBinNotFoundError,
  StockLocationHoldsStockError,
  StockLocationHostsActiveError,
  StockLocationNotActiveError,
  TransitArchiveError,
} from "../../errors/location-errors.js";
import { StockLocation } from "../stock-location.js";

const EMPTY = { holdsStock: false, activeHosted: [], incomingTransfers: [] };

function warehouse(id = "w1"): StockLocation {
  return StockLocation.openWarehouse({ id, name: "Entrepôt de Lyon", binId: `${id}-general` });
}

describe("StockLocation — la naissance", () => {
  it("un entrepôt et une boutique naissent avec leur adresse GENERAL", () => {
    const shop = StockLocation.openShop({ id: "s1", name: " Boutique Bellecour ", binId: "b1" });
    expect(shop.toPersistence()).toEqual({
      id: "s1",
      kind: "shop",
      name: "Boutique Bellecour",
      hostedInId: null,
      status: "active",
      bins: [{ id: "b1", code: "GENERAL", founding: true, status: "active" }],
    });
    expect(warehouse().bins.map((bin) => bin.code)).toEqual(["GENERAL"]);
  });

  it("l'en-ligne est hébergé par un entrepôt actif, sans adresse à lui", () => {
    const online = StockLocation.openOnline({ id: "o1", name: "En ligne", host: warehouse() });
    expect(online.hostedInId).toBe("w1");
    expect(online.bins).toEqual([]);
    expect(online.isHostedBy(warehouse())).toBe(true);
  });

  it("la quarantaine est hébergée, sur sa propre adresse QUARANTAINE", () => {
    const quarantine = StockLocation.openQuarantine({
      id: "q1",
      name: "Quarantaine Lyon",
      host: warehouse(),
      binId: "qb",
    });
    expect(quarantine.hostedInId).toBe("w1");
    expect(quarantine.bins).toEqual([
      { id: "qb", code: "QUARANTAINE", founding: true, status: "active" },
    ]);
  });

  it("le transit naît sur sa seule adresse TRANSIT", () => {
    const transit = StockLocation.openTransit({ id: "t", name: "Transit", binId: "tb" });
    expect(transit.bins.map((bin) => bin.code)).toEqual(["TRANSIT"]);
  });

  it("refuse un hôte qui n'est pas un entrepôt actif", () => {
    const shop = StockLocation.openShop({ id: "s1", name: "Boutique", binId: "b1" });
    expect(() => StockLocation.openOnline({ id: "o", name: "En ligne", host: shop })).toThrow(
      InvalidHostError,
    );
    const archived = warehouse();
    archived.archive(EMPTY);
    expect(() =>
      StockLocation.openQuarantine({ id: "q", name: "Q", host: archived, binId: "qb" }),
    ).toThrow(InvalidHostError);
  });

  it.each(["", "   ", "x".repeat(81)])("refuse le nom « %s »", (name) => {
    expect(() => StockLocation.openShop({ id: "s", name, binId: "b" })).toThrow(
      InvalidStockLocationNameError,
    );
  });
});

describe("StockLocation — les adresses", () => {
  it("ajoute une adresse normalisée, unique dans l'emplacement", () => {
    const location = warehouse();
    location.addBin("b2", "a-03-2");
    expect(location.bins.map((bin) => bin.code)).toEqual(["GENERAL", "A-03-2"]);
    expect(() => location.addBin("b3", "A-03-2 ")).toThrow(BinCodeTakenError);
  });

  it("un code archivé reste pris", () => {
    const location = warehouse();
    location.addBin("b2", "A-1");
    location.archiveBin("b2", false);
    expect(() => location.addBin("b3", "A-1")).toThrow(BinCodeTakenError);
  });

  it("l'en-ligne et le transit ne prennent pas d'adresse", () => {
    const online = StockLocation.openOnline({ id: "o", name: "En ligne", host: warehouse() });
    expect(() => online.addBin("b", "A-1")).toThrow(BinsNotAllowedError);
    const transit = StockLocation.openTransit({ id: "t", name: "Transit", binId: "tb" });
    expect(() => transit.addBin("b", "A-1")).toThrow(BinsNotAllowedError);
  });

  it("archive une adresse vide, une fois ; refuse celle qui porte des pièces ou celle de naissance", () => {
    const location = warehouse();
    location.addBin("b2", "A-1");
    expect(() => location.archiveBin("b2", true)).toThrow(BinHoldsStockError);
    expect(location.archiveBin("b2", false)).toBe(true);
    expect(location.archiveBin("b2", false)).toBe(false);
    expect(() => location.archiveBin("w1-general", false)).toThrow(FoundingBinArchiveError);
    expect(() => location.archiveBin("nope", false)).toThrow(StockBinNotFoundError);
  });

  it("un emplacement archivé ne prend plus d'adresse", () => {
    const location = warehouse();
    location.archive(EMPTY);
    expect(() => location.addBin("b2", "A-1")).toThrow(StockLocationNotActiveError);
  });
});

describe("StockLocation — tenir des pièces", () => {
  it("un emplacement tient ses adresses actives", () => {
    const location = warehouse();
    location.addBin("b2", "A-1");
    expect(() => location.assertHolds("b2", null)).not.toThrow();
    location.archiveBin("b2", false);
    expect(() => location.assertHolds("b2", null)).toThrow(StockBinNotFoundError);
  });

  it("l'en-ligne tient sur les adresses de son entrepôt, et seulement elles", () => {
    const host = warehouse();
    const online = StockLocation.openOnline({ id: "o", name: "En ligne", host });
    expect(() => online.assertHolds("w1-general", host)).not.toThrow();
    expect(() => online.assertHolds("w1-general", null)).toThrow(StockBinNotFoundError);
    expect(() => online.assertHolds("w2-general", warehouse("w2"))).toThrow(StockBinNotFoundError);
  });

  it("un emplacement archivé ne tient rien", () => {
    const location = warehouse();
    location.archive(EMPTY);
    expect(() => location.assertHolds("w1-general", null)).toThrow(StockLocationNotActiveError);
  });
});

describe("StockLocation — l'archivage", () => {
  it("archive un emplacement vide, une fois", () => {
    const location = warehouse();
    expect(location.archive(EMPTY)).toBe(true);
    expect(location.archive(EMPTY)).toBe(false);
    expect(location.status).toBe("archived");
  });

  it("refuse un emplacement qui a du stock, un entrepôt qui héberge encore", () => {
    expect(() =>
      warehouse().archive({ holdsStock: true, activeHosted: [], incomingTransfers: [] }),
    ).toThrow(StockLocationHoldsStockError);
    expect(() =>
      warehouse().archive({ holdsStock: false, activeHosted: ["En ligne"], incomingTransfers: [] }),
    ).toThrow(/héberge encore « En ligne »/u);
    expect(() =>
      warehouse().archive({ holdsStock: false, activeHosted: ["X"], incomingTransfers: [] }),
    ).toThrow(StockLocationHostsActiveError);
  });

  it("le transit ne s'archive pas", () => {
    const transit = StockLocation.openTransit({ id: "t", name: "Transit", binId: "tb" });
    expect(() => transit.archive(EMPTY)).toThrow(TransitArchiveError);
  });

  it("se relit tel qu'il s'est écrit", () => {
    const location = warehouse();
    location.addBin("b2", "A-1");
    const again = StockLocation.rehydrate(location.toPersistence());
    expect(again.toPersistence()).toEqual(location.toPersistence());
  });
});
