import {
  DAYS,
  departedShipment,
  plannedShipment,
  shippable,
} from "../../domain/entities/__tests__/shipment-fixtures.js";
import {
  OrderItemNotFoundError,
  ShipmentDestinationNotWarehouseError,
  ShipmentExceedsOrderError,
  ShipmentNotFoundError,
} from "../../domain/errors/shipment-errors.js";
import { CancelShipmentCommand, CancelShipmentHandler } from "../cancel-shipment.js";
import {
  ChangeShipmentDestinationCommand,
  ChangeShipmentDestinationHandler,
} from "../change-shipment-destination.js";
import { ChangeShipmentEtaCommand, ChangeShipmentEtaHandler } from "../change-shipment-eta.js";
import { PlanShipmentCommand, PlanShipmentHandler } from "../plan-shipment.js";
import {
  RecordShipmentArrivalCommand,
  RecordShipmentArrivalHandler,
} from "../record-shipment-arrival.js";
import {
  RecordShipmentDepartureCommand,
  RecordShipmentDepartureHandler,
} from "../record-shipment-departure.js";
import { SetShipmentLineCommand, SetShipmentLineHandler } from "../set-shipment-line.js";
import { SweepLateShipmentsHandler } from "../sweep-late-shipments.js";
import { shipmentWorld, type ShipmentWorld } from "./shipment-doubles.js";

const facts = (w: ShipmentWorld) => w.journal.facts.map((fact) => [fact.type, fact.payload]);

describe("PlanShipmentHandler", () => {
  const plan = (w: ShipmentWorld) =>
    new PlanShipmentHandler(w.shipments, w.warehouses, w.journal, w.uow, w.ids, w.clock, w.intents);
  const payload = {
    reference: "MSKU-1",
    carrier: "Maersk",
    destinationLocationId: "wh-1",
    expectedArrivalOn: DAYS.expected,
  };

  it("ouvre le conteneur une fois par intention", async () => {
    const w = shipmentWorld();
    w.warehouses.names.set("wh-1", "Entrepôt de Lyon");
    const command = new PlanShipmentCommand(payload, "staff-1", "k-1");
    const id = await plan(w).execute(command);
    expect(await plan(w).execute(command)).toBe(id);
    expect(w.shipments.rows.size).toBe(1);
    expect(facts(w)).toEqual([
      [
        "folie_shop_shipment.planned",
        { subjectLabel: "MSKU-1", destinationId: "wh-1", expectedArrivalOn: DAYS.expected },
      ],
    ]);
  });

  it("refuse une destination que le stock ne connaît pas comme entrepôt", async () => {
    const w = shipmentWorld();
    await expect(
      plan(w).execute(new PlanShipmentCommand(payload, "staff-1", "k-1")),
    ).rejects.toBeInstanceOf(ShipmentDestinationNotWarehouseError);
    expect(w.shipments.rows.size).toBe(0);
  });
});

describe("SetShipmentLineHandler", () => {
  const set = (w: ShipmentWorld, orderItemId: string, pieces: number) =>
    new SetShipmentLineHandler(w.shipments, w.items, w.journal, w.uow).execute(
      new SetShipmentLineCommand("sh-1", orderItemId, pieces),
    );

  it("pose la ligne, cite la commande, et ne réécrit pas la même quantité", async () => {
    const w = shipmentWorld();
    w.shipments.seed(plannedShipment());
    w.items.items.set("it-1", shippable());
    await set(w, "it-1", 40);
    await set(w, "it-1", 40);
    expect(w.shipments.saves).toBe(1);
    expect(facts(w)).toEqual([
      [
        "folie_shop_shipment.line_set",
        {
          subjectLabel: "MSKU-1234565",
          orderItemId: "it-1",
          order: "PO-2000-0001",
          sku: "MUG",
          pieces: 40,
        },
      ],
    ]);
  });

  it("refuse un article inconnu et un dépassement", async () => {
    const w = shipmentWorld();
    w.shipments.seed(plannedShipment());
    w.items.items.set("it-1", shippable({ shippedElsewhere: 90 }));
    await expect(set(w, "it-9", 1)).rejects.toBeInstanceOf(OrderItemNotFoundError);
    await expect(set(w, "it-1", 11)).rejects.toBeInstanceOf(ShipmentExceedsOrderError);
    expect(w.shipments.saves).toBe(0);
  });
});

describe("les gestes datés", () => {
  it("constatent départ, nouvelle prévision et arrivée, au jour de Paris", async () => {
    const w = shipmentWorld();
    const shipment = plannedShipment();
    shipment.setLine(shippable(), 40);
    w.shipments.seed(shipment);
    const ports = [w.shipments, w.journal, w.uow] as const;
    await new RecordShipmentDepartureHandler(...ports, w.clock).execute(
      new RecordShipmentDepartureCommand("sh-1", DAYS.departure),
    );
    await new ChangeShipmentEtaHandler(...ports).execute(
      new ChangeShipmentEtaCommand("sh-1", DAYS.expected),
    );
    await new RecordShipmentArrivalHandler(...ports, w.clock).execute(
      new RecordShipmentArrivalCommand("sh-1", DAYS.today),
    );
    const subjectLabel = "MSKU-1234565";
    expect(facts(w)).toEqual([
      ["folie_shop_shipment.departed", { subjectLabel, departedOn: DAYS.departure }],
      ["folie_shop_shipment.eta_changed", { subjectLabel, from: null, to: DAYS.expected }],
      ["folie_shop_shipment.arrived", { subjectLabel, arrivedOn: DAYS.today }],
    ]);
  });

  it("change la destination en disant l'ancienne", async () => {
    const w = shipmentWorld();
    w.shipments.seed(departedShipment());
    w.warehouses.names.set("wh-2", "Entrepôt de Porto");
    await new ChangeShipmentDestinationHandler(w.shipments, w.warehouses, w.journal, w.uow).execute(
      new ChangeShipmentDestinationCommand("sh-1", "wh-2"),
    );
    expect(w.journal.facts[0]?.payload).toMatchObject({ from: "wh-1", to: "wh-2" });
  });

  it("rend 404 pour un conteneur inconnu", async () => {
    const w = shipmentWorld();
    await expect(
      new CancelShipmentHandler(w.shipments, w.journal, w.uow).execute(
        new CancelShipmentCommand("sh-9"),
      ),
    ).rejects.toBeInstanceOf(ShipmentNotFoundError);
  });
});

describe("SweepLateShipmentsHandler", () => {
  const sweep = (w: ShipmentWorld) => new SweepLateShipmentsHandler(w.late, w.bell, w.clock);
  const late = {
    id: "sh-1",
    reference: "MSKU-1",
    carrier: "Maersk",
    expectedArrivalOn: DAYS.expected,
  };

  it("sonne une fois par conteneur et par date prévue", async () => {
    const w = shipmentWorld();
    w.late.late.push(late);
    expect(await sweep(w).execute()).toEqual({ noticed: 1 });
    expect(await sweep(w).execute()).toEqual({ noticed: 0 });
    expect(w.late.asked).toEqual([DAYS.today, DAYS.today]);
    expect(w.bell.notices).toHaveLength(1);
    expect(w.bell.notices[0]).toMatchObject({
      subject: "Conteneur MSKU-1 en retard",
      audience: "folie_shop_purchasing:write",
      idempotencyKey: `notification:folie_shop.shipment_late:sh-1:${DAYS.expected}`,
    });
    expect(w.bell.notices[0]?.body).toContain("prévu le 10/02/2000");
  });

  it("sonne de nouveau pour une date repoussée puis dépassée", async () => {
    const w = shipmentWorld();
    w.late.late.push(late);
    await sweep(w).execute();
    w.late.late.splice(0, 1, { ...late, expectedArrivalOn: DAYS.arrival });
    expect(await sweep(w).execute()).toEqual({ noticed: 1 });
    expect(new Set(w.bell.notices.map((notice) => notice.idempotencyKey)).size).toBe(2);
  });
});
