import {
  ArrivalBeforeDepartureError,
  InvalidShipmentDayError,
  InvalidShipmentReferenceError,
  InvalidShippedQuantityError,
  OrderNotShippableError,
  ShipmentDayInFutureError,
  ShipmentDestinationNotWarehouseError,
  ShipmentEmptyError,
  ShipmentExceedsOrderError,
  ShipmentLineNotFoundError,
  ShipmentStatusError,
} from "../../errors/shipment-errors.js";
import { isLate, type Shipment } from "../shipment.js";
import { DAYS, departedShipment, plannedShipment, shippable } from "./shipment-fixtures.js";

const contents = (shipment: Shipment) =>
  Object.fromEntries(shipment.lines.map((line) => [line.orderItemId, line.pieces]));

describe("Shipment.plan", () => {
  it("naît prévu et vide, transporteur vide compris", () => {
    const shipment = plannedShipment({ reference: "  MSKU-1 ", carrier: "  " });
    expect(shipment.toPersistence()).toMatchObject({
      reference: "MSKU-1",
      carrier: null,
      status: "planned",
      departedOn: null,
      arrivedOn: null,
      lines: [],
    });
  });

  it("refuse une référence vide, un jour inventé, une destination qui n'est pas un entrepôt", () => {
    expect(() => plannedShipment({ reference: " " })).toThrow(InvalidShipmentReferenceError);
    expect(() => plannedShipment({ expectedArrivalOn: "2000-02-31" })).toThrow(
      InvalidShipmentDayError,
    );
    expect(() => plannedShipment({ destination: { id: "shop-1", name: null } })).toThrow(
      ShipmentDestinationNotWarehouseError,
    );
  });
});

describe("le contenu", () => {
  it("prend jusqu'au reste à expédier, pas une pièce de plus", () => {
    const shipment = plannedShipment();
    const item = shippable({ ordered: 100, shippedElsewhere: 30 });
    expect(() => shipment.setLine(item, 71)).toThrow(ShipmentExceedsOrderError);
    expect(shipment.setLine(item, 70)).toBe(true);
    expect(shipment.setLine(item, 70)).toBe(false);
    expect(contents(shipment)).toEqual({ "it-1": 70 });
  });

  it("baisse une ligne même quand la commande est soldée, mais ne la monte plus", () => {
    const shipment = plannedShipment();
    shipment.setLine(shippable(), 40);
    const closed = shippable({ orderStatus: "closed" });
    expect(() => shipment.setLine(closed, 41)).toThrow(OrderNotShippableError);
    expect(shipment.setLine(closed, 39)).toBe(true);
  });

  it.each([0, -1, 1.5])("refuse %s pièces", (pieces) => {
    expect(() => plannedShipment().setLine(shippable(), pieces)).toThrow(
      InvalidShippedQuantityError,
    );
  });

  it("retire une ligne, mais garde la dernière d'un conteneur en route", () => {
    const planned = plannedShipment();
    planned.setLine(shippable(), 40);
    expect(() => planned.removeLine("it-9")).toThrow(ShipmentLineNotFoundError);
    planned.removeLine("it-1");
    expect(contents(planned)).toEqual({});
    expect(() => departedShipment().removeLine("it-1")).toThrow(ShipmentEmptyError);
  });

  it("charge la liste d'un fournisseur sans toucher aux lignes des autres", () => {
    const shipment = plannedShipment();
    shipment.setLine(shippable({ orderItemId: "ningbo-1" }), 10);
    shipment.setLine(shippable({ orderItemId: "porto-1" }), 5);
    shipment.loadList(
      ["ningbo-1"],
      [{ item: shippable({ orderItemId: "ningbo-2" }), pieces: 100 }],
    );
    expect(contents(shipment)).toEqual({ "porto-1": 5, "ningbo-2": 100 });
    expect(() => shipment.loadList([], [{ item: shippable({ ordered: 1 }), pieces: 2 }])).toThrow(
      ShipmentExceedsOrderError,
    );
  });

  it("se fige à l'arrivée", () => {
    const shipment = departedShipment();
    shipment.arrive(DAYS.arrival, DAYS.today);
    expect(() => shipment.setLine(shippable(), 10)).toThrow(ShipmentStatusError);
    expect(() => shipment.removeLine("it-1")).toThrow(ShipmentStatusError);
    expect(() => shipment.loadList([], [])).toThrow(ShipmentStatusError);
  });
});

describe("les dates et les états", () => {
  it("part avec au moins une ligne, un jour passé, et corrige ce jour", () => {
    const shipment = plannedShipment();
    expect(() => shipment.depart(DAYS.departure, DAYS.today)).toThrow(ShipmentEmptyError);
    shipment.setLine(shippable(), 1);
    expect(() => shipment.depart("2000-03-02", DAYS.today)).toThrow(ShipmentDayInFutureError);
    expect(shipment.depart(DAYS.departure, DAYS.today)).toBe(true);
    expect(shipment.depart(DAYS.departure, DAYS.today)).toBe(false);
    expect(shipment.depart("2000-01-11", DAYS.today)).toBe(true);
    expect(shipment.departedOn).toBe("2000-01-11");
  });

  it("n'arrive qu'une fois parti, pas avant son départ", () => {
    expect(() => plannedShipment().arrive(DAYS.arrival, DAYS.today)).toThrow(ShipmentStatusError);
    const shipment = departedShipment();
    expect(() => shipment.arrive("2000-01-09", DAYS.today)).toThrow(ArrivalBeforeDepartureError);
    expect(shipment.arrive(DAYS.departure, DAYS.today)).toBe(true);
    expect(shipment.arrive(DAYS.departure, DAYS.today)).toBe(false);
    expect(shipment.status).toBe("arrived");
  });

  it("annule un conteneur prévu, déclare perdu un conteneur en route, jamais l'inverse", () => {
    const planned = plannedShipment();
    expect(() => planned.declareLost()).toThrow(ShipmentStatusError);
    expect(planned.cancel()).toBe(true);
    expect(planned.cancel()).toBe(false);
    const departed = departedShipment();
    expect(() => departed.cancel()).toThrow(ShipmentStatusError);
    expect(departed.declareLost()).toBe(true);
    expect(departed.declareLost()).toBe(false);
    expect(contents(departed)).toEqual({ "it-1": 40 });
  });

  it("change de destination en chemin seulement", () => {
    const shipment = departedShipment();
    expect(shipment.changeDestination({ id: "wh-1", name: null })).toBe(false);
    expect(() => shipment.changeDestination({ id: "wh-2", name: null })).toThrow(
      ShipmentDestinationNotWarehouseError,
    );
    expect(shipment.changeDestination({ id: "wh-2", name: "Porto" })).toBe(true);
    shipment.arrive(DAYS.arrival, DAYS.today);
    expect(() => shipment.changeDestination({ id: "wh-1", name: "Lyon" })).toThrow(
      ShipmentStatusError,
    );
    expect(() => shipment.changeExpectedArrival(DAYS.expected)).toThrow(ShipmentStatusError);
    expect(shipment.changeDetails({ reference: "MSKU-9", carrier: "Maersk" })).toBe(true);
    expect(shipment.changeDetails({ reference: "MSKU-9", carrier: "Maersk" })).toBe(false);
  });
});

describe("isLate", () => {
  const late = (shipment: Shipment, today: string) => isLate(shipment.toPersistence(), today);

  it("commence le lendemain de l'arrivée prévue, et finit à l'arrivée", () => {
    const shipment = departedShipment();
    expect(late(shipment, DAYS.today)).toBe(false);
    shipment.changeExpectedArrival(DAYS.expected);
    expect(late(shipment, DAYS.expected)).toBe(false);
    expect(late(shipment, "2000-02-11")).toBe(true);
    shipment.arrive(DAYS.arrival, DAYS.today);
    expect(late(shipment, DAYS.today)).toBe(false);
  });

  it("vaut aussi pour un conteneur jamais parti, pas pour un annulé", () => {
    const shipment = plannedShipment({ expectedArrivalOn: DAYS.expected });
    expect(late(shipment, DAYS.today)).toBe(true);
    shipment.cancel();
    expect(late(shipment, DAYS.today)).toBe(false);
  });
});
