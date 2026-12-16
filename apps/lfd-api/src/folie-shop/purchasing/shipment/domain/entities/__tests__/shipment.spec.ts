import {
  ArrivalBeforeDepartureError,
  InvalidCarrierError,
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

describe("les gelés : annulé et perdu", () => {
  const cancelled = () => {
    const shipment = plannedShipment();
    shipment.setLine(shippable(), 40);
    shipment.cancel();
    return shipment;
  };
  const lost = () => {
    const shipment = departedShipment();
    shipment.declareLost();
    return shipment;
  };

  // Un conteneur sorti du jeu garde ses lignes (elles sont rendues au reste à
  // expédier par la lecture) mais plus aucun geste ne le rouvre.
  it.each([
    ["annulé", cancelled],
    ["perdu", lost],
  ])("un conteneur %s ne se rouvre par aucun geste", (_word, make) => {
    const shipment = make();
    const before = shipment.toPersistence();
    expect(() => shipment.setLine(shippable(), 10)).toThrow(ShipmentStatusError);
    expect(() => shipment.removeLine("it-1")).toThrow(ShipmentStatusError);
    expect(() => shipment.loadList([], [])).toThrow(ShipmentStatusError);
    expect(() => shipment.depart(DAYS.departure, DAYS.today)).toThrow(ShipmentStatusError);
    expect(() => shipment.arrive(DAYS.arrival, DAYS.today)).toThrow(ShipmentStatusError);
    expect(() => shipment.changeExpectedArrival(DAYS.expected)).toThrow(ShipmentStatusError);
    expect(() => shipment.changeDestination({ id: "wh-2", name: "Porto" })).toThrow(
      ShipmentStatusError,
    );
    expect(() => shipment.changeDetails({ reference: "MSKU-9", carrier: null })).toThrow(
      ShipmentStatusError,
    );
    expect(shipment.toPersistence()).toEqual(before);
    expect(contents(shipment)).toEqual({ "it-1": 40 });
  });

  it("ne passe pas de l'un à l'autre", () => {
    expect(() => cancelled().declareLost()).toThrow(ShipmentStatusError);
    expect(() => lost().cancel()).toThrow(ShipmentStatusError);
  });

  it("un conteneur arrivé ne s'annule plus, ne se perd plus, ne repart plus", () => {
    const shipment = departedShipment();
    shipment.arrive(DAYS.arrival, DAYS.today);
    expect(() => shipment.cancel()).toThrow(ShipmentStatusError);
    expect(() => shipment.declareLost()).toThrow(ShipmentStatusError);
    expect(() => shipment.depart(DAYS.departure, DAYS.today)).toThrow(ShipmentStatusError);
    expect(shipment.status).toBe("arrived");
  });
});

describe("les bornes de jours", () => {
  // Les bornes sont inclusives : le jour même est un jour passé, le lendemain
  // n'est pas encore arrivé.
  it("accepte aujourd'hui, refuse demain, pour le départ comme pour l'arrivée", () => {
    const shipment = plannedShipment();
    shipment.setLine(shippable(), 1);
    expect(() => shipment.depart("2000-03-02", DAYS.today)).toThrow(ShipmentDayInFutureError);
    expect(shipment.depart(DAYS.today, DAYS.today)).toBe(true);
    expect(() => shipment.arrive("2000-03-02", DAYS.today)).toThrow(ShipmentDayInFutureError);
    expect(shipment.arrive(DAYS.today, DAYS.today)).toBe(true);
  });

  it("peut arriver le jour même de son départ, pas la veille", () => {
    const shipment = departedShipment();
    expect(() => shipment.arrive("2000-01-09", DAYS.today)).toThrow(ArrivalBeforeDepartureError);
    expect(shipment.arrive(DAYS.departure, DAYS.today)).toBe(true);
    expect(shipment.arrivedOn).toBe(DAYS.departure);
  });

  it("corrige le jour d'arrivée sans changer d'état, mais pas avant le départ", () => {
    const shipment = departedShipment();
    shipment.arrive(DAYS.arrival, DAYS.today);
    expect(shipment.arrive("2000-02-13", DAYS.today)).toBe(true);
    expect(shipment.arrivedOn).toBe("2000-02-13");
    expect(shipment.status).toBe("arrived");
    expect(() => shipment.arrive("2000-01-09", DAYS.today)).toThrow(ArrivalBeforeDepartureError);
    expect(shipment.arrivedOn).toBe("2000-02-13");
  });

  it("refuse un jour qui glisserait, accepte le 29 février d'une année bissextile", () => {
    const shipment = plannedShipment();
    for (const day of ["2001-02-29", "2000-04-31", "2000-2-3", "10/02/2000", ""]) {
      expect(() => shipment.changeExpectedArrival(day)).toThrow(InvalidShipmentDayError);
    }
    expect(shipment.changeExpectedArrival(" 2000-02-29 ")).toBe(true);
    expect(shipment.expectedArrivalOn).toBe("2000-02-29");
  });
});

describe("l'arrivée prévue", () => {
  it("passe de rien à une date, redite elle ne change rien, repoussée elle change", () => {
    const shipment = departedShipment();
    expect(shipment.expectedArrivalOn).toBeNull();
    expect(shipment.changeExpectedArrival(DAYS.expected)).toBe(true);
    expect(shipment.changeExpectedArrival(DAYS.expected)).toBe(false);
    expect(shipment.changeExpectedArrival(DAYS.arrival)).toBe(true);
    expect(shipment.expectedArrivalOn).toBe(DAYS.arrival);
  });

  it("un jour invalide ne touche pas à la date en place", () => {
    const shipment = plannedShipment({ expectedArrivalOn: DAYS.expected });
    expect(() => shipment.changeExpectedArrival("2000-02-31")).toThrow(InvalidShipmentDayError);
    expect(shipment.expectedArrivalOn).toBe(DAYS.expected);
  });
});

describe("le contenu : les frontières du reste à expédier", () => {
  it("ne monte pas une ligne quand les autres conteneurs ont déjà tout pris", () => {
    const shipment = plannedShipment();
    const exhausted = shippable({ ordered: 100, shippedElsewhere: 100 });
    expect(() => shipment.setLine(exhausted, 1)).toThrow(ShipmentExceedsOrderError);
    expect(shipment.lines).toEqual([]);
  });

  // La commande a pu être réduite après la pose de la ligne : le reste est
  // négatif, la ligne se baisse toujours mais ne se monte plus.
  it("baisse une ligne même quand la commande a été réduite en dessous", () => {
    const shipment = plannedShipment();
    shipment.setLine(shippable(), 40);
    const reduced = shippable({ ordered: 10, shippedElsewhere: 20 });
    expect(() => shipment.setLine(reduced, 41)).toThrow(ShipmentExceedsOrderError);
    expect(shipment.setLine(reduced, 39)).toBe(true);
    expect(shipment.setLine(reduced, 39)).toBe(false);
  });

  it("redire la même quantité d'une commande soldée ne refuse rien", () => {
    const shipment = plannedShipment();
    shipment.setLine(shippable(), 40);
    expect(shipment.setLine(shippable({ orderStatus: "closed" }), 40)).toBe(false);
  });

  it.each([Number.NaN, Number.POSITIVE_INFINITY])("refuse %s pièces", (pieces) => {
    const shipment = plannedShipment();
    expect(() => shipment.setLine(shippable(), pieces)).toThrow(InvalidShippedQuantityError);
    expect(shipment.lines).toEqual([]);
  });

  it("garde les lignes intactes quand une ligne d'une liste dépasse", () => {
    const shipment = plannedShipment();
    shipment.setLine(shippable({ orderItemId: "ningbo-1" }), 10);
    const before = shipment.toPersistence();
    const fits = { item: shippable({ orderItemId: "ningbo-2" }), pieces: 5 };
    const exceeds = { item: shippable({ orderItemId: "ningbo-3", ordered: 4 }), pieces: 5 };
    expect(() => shipment.loadList(["ningbo-1"], [fits, exceeds])).toThrow(
      ShipmentExceedsOrderError,
    );
    expect(shipment.toPersistence()).toEqual(before);
  });

  it("n'accepte pas d'une liste une commande qui n'est plus en cours", () => {
    const shipment = plannedShipment();
    const closed = shippable({ orderStatus: "closed" });
    expect(() => shipment.loadList([], [{ item: closed, pieces: 1 }])).toThrow(
      OrderNotShippableError,
    );
  });

  it("confirme ou réduit d'une liste les pièces d'une commande soldée déjà là, sans les monter", () => {
    const shipment = plannedShipment();
    shipment.setLine(shippable(), 5);
    const closed = shippable({ orderStatus: "closed" });
    shipment.loadList(["it-1"], [{ item: closed, pieces: 5 }]);
    shipment.loadList(["it-1"], [{ item: closed, pieces: 3 }]);
    expect(contents(shipment)).toEqual({ "it-1": 3 });
    expect(() => shipment.loadList(["it-1"], [{ item: closed, pieces: 4 }])).toThrow(
      OrderNotShippableError,
    );
    const cancelled = shippable({ orderStatus: "cancelled" });
    expect(() => shipment.loadList(["it-1"], [{ item: cancelled, pieces: 3 }])).toThrow(
      OrderNotShippableError,
    );
  });

  it("prend jusqu'au reste exact d'une liste, pas une pièce de plus", () => {
    const shipment = plannedShipment();
    const item = shippable({ ordered: 100, shippedElsewhere: 30 });
    expect(() => shipment.loadList([], [{ item, pieces: 71 }])).toThrow(ShipmentExceedsOrderError);
    shipment.loadList([], [{ item, pieces: 70 }]);
    expect(contents(shipment)).toEqual({ "it-1": 70 });
  });

  it("ne vide pas un conteneur en route par une liste vide, il le permet à l'état prévu", () => {
    const departed = departedShipment();
    expect(() => departed.loadList(["it-1"], [])).toThrow(ShipmentEmptyError);
    expect(contents(departed)).toEqual({ "it-1": 40 });
    const planned = plannedShipment();
    planned.setLine(shippable(), 40);
    planned.loadList(["it-1"], []);
    expect(planned.lines).toEqual([]);
  });
});

describe("la référence et le transporteur", () => {
  it("garde 64 caractères, refuse 65, et ne change rien en cas de refus", () => {
    expect(plannedShipment({ reference: "r".repeat(64) }).reference).toHaveLength(64);
    expect(() => plannedShipment({ reference: "r".repeat(65) })).toThrow(
      InvalidShipmentReferenceError,
    );
    expect(() => plannedShipment({ carrier: "c".repeat(65) })).toThrow(InvalidCarrierError);
    const shipment = plannedShipment({ carrier: "Maersk" });
    expect(() => shipment.changeDetails({ reference: "r".repeat(65), carrier: null })).toThrow(
      InvalidShipmentReferenceError,
    );
    expect(shipment.toPersistence()).toMatchObject({
      reference: "MSKU-1234565",
      carrier: "Maersk",
    });
  });

  // Les blancs ne sont pas un changement : le formulaire réenregistré tel quel
  // ne doit rien tracer.
  it("compare après nettoyage : des blancs, ou un transporteur vide contre rien, ne changent rien", () => {
    const shipment = plannedShipment();
    expect(shipment.changeDetails({ reference: "  MSKU-1234565 ", carrier: "   " })).toBe(false);
    expect(shipment.changeDetails({ reference: "MSKU-1234565", carrier: "" })).toBe(false);
    expect(shipment.changeDetails({ reference: "MSKU-1234565", carrier: " Maersk " })).toBe(true);
    expect(shipment.changeDetails({ reference: "MSKU-1234565", carrier: null })).toBe(true);
    expect(shipment.toPersistence().carrier).toBeNull();
  });

  it("se corrige encore à l'arrivée, avant la réception seulement", () => {
    const shipment = departedShipment();
    shipment.arrive(DAYS.arrival, DAYS.today);
    expect(shipment.changeDetails({ reference: "MSKU-FINAL", carrier: null })).toBe(true);
  });
});

describe("isLate : les frontières", () => {
  const late = (shipment: Shipment, today: string) => isLate(shipment.toPersistence(), today);

  it("ne l'est jamais sans date prévue, ni perdu", () => {
    expect(late(departedShipment(), "2099-01-01")).toBe(false);
    const lost = departedShipment();
    lost.changeExpectedArrival(DAYS.expected);
    lost.declareLost();
    expect(late(lost, DAYS.today)).toBe(false);
  });

  it("reste en retard tant que l'arrivée n'est pas constatée, et cesse si la date est repoussée", () => {
    const shipment = departedShipment();
    shipment.changeExpectedArrival(DAYS.expected);
    expect(late(shipment, DAYS.today)).toBe(true);
    shipment.changeExpectedArrival(DAYS.today);
    expect(late(shipment, DAYS.today)).toBe(false);
  });

  it("ne l'est pas réceptionné, même daté dans le passé", () => {
    const snapshot = departedShipment().toPersistence();
    expect(isLate({ status: "received", expectedArrivalOn: DAYS.expected }, DAYS.today)).toBe(
      false,
    );
    expect(isLate({ ...snapshot, expectedArrivalOn: DAYS.expected }, DAYS.today)).toBe(true);
  });
});

/**
 * Régression : une liste qui redisait un article en faisait deux lignes, et
 * chacune tenait seule dans le reste à expédier.
 */
describe("Shipment.loadList — une ligne par article", () => {
  it("additionne les pièces d'un article redit, et juge le total", () => {
    const shipment = plannedShipment();
    const item = shippable({ ordered: 100 });
    shipment.loadList(
      [],
      [
        { item, pieces: 60 },
        { item, pieces: 40 },
      ],
    );
    expect(shipment.toPersistence().lines).toEqual([
      { orderItemId: item.orderItemId, pieces: 100 },
    ]);
    const twice = [
      { item, pieces: 60 },
      { item, pieces: 60 },
    ];
    expect(() => shipment.loadList([], twice)).toThrow(ShipmentExceedsOrderError);
  });

  it("remplace la ligne déjà posée du même article", () => {
    const shipment = plannedShipment();
    const item = shippable({ ordered: 100 });
    shipment.loadList([], [{ item, pieces: 5 }]);
    shipment.loadList([], [{ item, pieces: 10 }]);
    expect(shipment.toPersistence().lines).toEqual([{ orderItemId: item.orderItemId, pieces: 10 }]);
  });

  it.each([0, -3, 1.5])("refuse la quantité %s", (pieces) => {
    const item = shippable({ ordered: 100 });
    expect(() => plannedShipment().loadList([], [{ item, pieces }])).toThrow(
      InvalidShippedQuantityError,
    );
  });
});
