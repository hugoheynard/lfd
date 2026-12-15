import { InvalidReversalReasonError } from "../../../shared/domain/purchasing-shared-errors.js";
import {
  CostAlreadyReversedError,
  CostNotLateError,
  InvalidLandedCostAmountError,
  LandedCostNotFoundError,
  LandedCostsClosedError,
  LateCostBeforeReceiptError,
} from "../../domain/errors/landed-cost-errors.js";
import { ShipmentNotFoundError } from "../../../shipment/domain/errors/shipment-errors.js";
import { shipmentWorld } from "../../../shipment/application/__tests__/shipment-doubles.js";
import { LandedCosts, type LandedCostsSnapshot } from "../../domain/entities/landed-costs.js";
import { LandedCostsRepository } from "../../domain/ports/landed-costs.repository.js";
import { RecordingRevaluationDesk } from "../../../supplier-invoice/application/__tests__/supplier-invoice-doubles.js";
import { AddLateLandedCostCommand, AddLateLandedCostHandler } from "../add-late-landed-cost.js";
import { AddLandedCostCommand, AddLandedCostHandler } from "../add-landed-cost.js";
import {
  ReverseLateLandedCostCommand,
  ReverseLateLandedCostHandler,
} from "../reverse-late-landed-cost.js";
import { WithdrawLandedCostCommand, WithdrawLandedCostHandler } from "../withdraw-landed-cost.js";

class InMemoryCosts extends LandedCostsRepository {
  readonly rows = new Map<string, LandedCostsSnapshot>([
    [
      "sh-1",
      { shipmentId: "sh-1", shipmentReference: "MSKU-1", shipmentStatus: "arrived", costs: [] },
    ],
  ]);

  load(shipmentId: string): Promise<LandedCosts | null> {
    const row = this.rows.get(shipmentId);
    return Promise.resolve(row === undefined ? null : LandedCosts.rehydrate(row));
  }

  save(costs: LandedCosts): Promise<void> {
    this.rows.set(costs.shipmentId, costs.toPersistence());
    return Promise.resolve();
  }
}

const DUTY = {
  kind: "customs_duty",
  amountCents: 48_200,
  invoiceReference: null,
  allocation: "value",
} as const;

function world() {
  const w = { ...shipmentWorld(), costs: new InMemoryCosts() };
  return {
    ...w,
    add: new AddLandedCostHandler(w.costs, w.journal, w.uow, w.ids, w.clock, w.intents),
    withdraw: new WithdrawLandedCostHandler(w.costs, w.journal, w.uow, w.clock),
  };
}

describe("les frais d'approche", () => {
  it("s'ajoutent une fois par intention, et le journal n'en dit jamais le montant", async () => {
    const w = world();
    const command = new AddLandedCostCommand("sh-1", DUTY, "staff-1", "k-1");
    const id = await w.add.execute(command);
    expect(await w.add.execute(command)).toBe(id);
    await w.add.execute(new AddLandedCostCommand("sh-1", DUTY, "staff-1", "k-2"));
    expect(w.costs.rows.get("sh-1")?.costs).toHaveLength(2);
    expect(w.journal.facts[0]).toMatchObject({
      type: "folie_shop_shipment.cost_added",
      payload: { subjectLabel: "MSKU-1", costId: id, kind: "customs_duty" },
    });
    expect(JSON.stringify(w.journal.facts)).not.toContain("48200");
  });

  it("se retirent une fois, sans disparaître", async () => {
    const w = world();
    const id = await w.add.execute(new AddLandedCostCommand("sh-1", DUTY, "staff-1", "k-1"));
    await w.withdraw.execute(new WithdrawLandedCostCommand("sh-1", id));
    await w.withdraw.execute(new WithdrawLandedCostCommand("sh-1", id));
    expect(w.costs.rows.get("sh-1")?.costs).toMatchObject([{ amountCents: 48_200 }]);
    expect(w.journal.types()).toEqual([
      "folie_shop_shipment.cost_added",
      "folie_shop_shipment.cost_withdrawn",
    ]);
  });

  it("rendent 404 pour un conteneur inconnu", async () => {
    await expect(
      world().add.execute(new AddLandedCostCommand("sh-9", DUTY, "staff-1", "k-1")),
    ).rejects.toBeInstanceOf(ShipmentNotFoundError);
  });
});

describe("les frais d'approche : les refus ne laissent aucune trace", () => {
  const received = (w: ReturnType<typeof world>) =>
    w.costs.rows.set("sh-1", {
      shipmentId: "sh-1",
      shipmentReference: "MSKU-1",
      shipmentStatus: "received",
      costs: [],
    });

  it("un conteneur réceptionné refuse un frais : rien écrit, rien tracé", async () => {
    const w = world();
    received(w);
    const before = w.costs.rows.get("sh-1");
    await expect(
      w.add.execute(new AddLandedCostCommand("sh-1", DUTY, "staff-1", "k-1")),
    ).rejects.toBeInstanceOf(LandedCostsClosedError);
    expect(w.costs.rows.get("sh-1")).toEqual(before);
    expect(w.journal.types()).toEqual([]);
  });

  it("un montant nul est refusé, et la même clé réessayée avec le bon montant passe", async () => {
    const w = world();
    await expect(
      w.add.execute(
        new AddLandedCostCommand("sh-1", { ...DUTY, amountCents: 0 }, "staff-1", "k-1"),
      ),
    ).rejects.toBeInstanceOf(InvalidLandedCostAmountError);
    expect(w.costs.rows.get("sh-1")?.costs).toEqual([]);
    expect(w.journal.types()).toEqual([]);
    await w.add.execute(new AddLandedCostCommand("sh-1", DUTY, "staff-1", "k-1"));
    expect(w.costs.rows.get("sh-1")?.costs).toHaveLength(1);
  });

  it("retirer un frais inconnu est refusé, retirer sur un conteneur réceptionné aussi", async () => {
    const w = world();
    const id = await w.add.execute(new AddLandedCostCommand("sh-1", DUTY, "staff-1", "k-1"));
    await expect(
      w.withdraw.execute(new WithdrawLandedCostCommand("sh-1", "c-9")),
    ).rejects.toBeInstanceOf(LandedCostNotFoundError);
    await expect(
      w.withdraw.execute(new WithdrawLandedCostCommand("sh-9", id)),
    ).rejects.toBeInstanceOf(ShipmentNotFoundError);
    const row = w.costs.rows.get("sh-1");
    if (row !== undefined) {
      w.costs.rows.set("sh-1", { ...row, shipmentStatus: "received" });
    }
    await expect(
      w.withdraw.execute(new WithdrawLandedCostCommand("sh-1", id)),
    ).rejects.toBeInstanceOf(LandedCostsClosedError);
    expect(w.costs.rows.get("sh-1")?.costs[0]?.withdrawnAt).toBeNull();
    expect(w.journal.types()).toEqual(["folie_shop_shipment.cost_added"]);
  });

  it("retire à l'instant de l'horloge, et le journal dit la nature sans le montant", async () => {
    const w = world();
    const id = await w.add.execute(new AddLandedCostCommand("sh-1", DUTY, "staff-1", "k-1"));
    await w.withdraw.execute(new WithdrawLandedCostCommand("sh-1", id));
    expect(w.costs.rows.get("sh-1")?.costs[0]?.withdrawnAt).toEqual(w.clock.now());
    expect(w.journal.facts[1]).toMatchObject({
      type: "folie_shop_shipment.cost_withdrawn",
      payload: { costId: id, kind: "customs_duty" },
    });
    expect(JSON.stringify(w.journal.facts)).not.toContain("48200");
  });
});

describe("un frais connu après la réception", () => {
  function receivedWorld() {
    const w = world();
    const desk = new RecordingRevaluationDesk([]);
    w.costs.rows.set("sh-1", {
      shipmentId: "sh-1",
      shipmentReference: "MSKU-1",
      shipmentStatus: "received",
      costs: [],
    });
    const { costs, journal, uow, ids, clock, intents } = w;
    return {
      ...w,
      desk,
      addLate: new AddLateLandedCostHandler(costs, desk, journal, uow, ids, clock, intents),
      reverse: new ReverseLateLandedCostHandler(costs, desk, journal, uow, clock),
    };
  }

  it("s'écrit une fois par intention, part au stock, et ne se retire plus", async () => {
    const w = receivedWorld();
    const command = new AddLateLandedCostCommand("sh-1", DUTY, "staff-1", "k-1");
    const id = await w.addLate.execute(command);
    expect(await w.addLate.execute(command)).toBe(id);
    expect(w.desk.lateCosts).toEqual([
      { costId: id, shipmentId: "sh-1", amountCents: 48_200, allocation: "value" },
    ]);
    expect(w.costs.rows.get("sh-1")?.costs).toMatchObject([{ id, late: true, withdrawnAt: null }]);
    expect(w.journal.types()).toEqual(["folie_shop_shipment.late_cost_added"]);
    expect(JSON.stringify(w.journal.facts)).not.toContain("48200");
    await expect(
      w.withdraw.execute(new WithdrawLandedCostCommand("sh-1", id)),
    ).rejects.toBeInstanceOf(LandedCostsClosedError);
  });

  it("se contre-passe une fois, avec un motif que le journal tait", async () => {
    const w = receivedWorld();
    const id = await w.addLate.execute(
      new AddLateLandedCostCommand("sh-1", DUTY, "staff-1", "k-1"),
    );
    await expect(
      w.reverse.execute(new ReverseLateLandedCostCommand("sh-1", id, " ")),
    ).rejects.toBeInstanceOf(InvalidReversalReasonError);
    await w.reverse.execute(new ReverseLateLandedCostCommand("sh-1", id, "saisi 482 € de trop"));
    expect(w.desk.reversedCosts).toEqual([{ costId: id, shipmentId: "sh-1" }]);
    expect(w.costs.rows.get("sh-1")?.costs).toMatchObject([
      { amountCents: 48_200, reversal: { at: w.clock.now(), reason: "saisi 482 € de trop" } },
    ]);
    expect(w.journal.types().at(-1)).toBe("folie_shop_shipment.late_cost_reversed");
    expect(JSON.stringify(w.journal.facts)).not.toContain("482");
    await expect(
      w.reverse.execute(new ReverseLateLandedCostCommand("sh-1", id, "encore")),
    ).rejects.toBeInstanceOf(CostAlreadyReversedError);
    expect(w.desk.reversedCosts).toHaveLength(1);
  });

  it("un frais saisi avant la réception ne se contre-passe pas", async () => {
    const w = world();
    const id = await w.add.execute(new AddLandedCostCommand("sh-1", DUTY, "staff-1", "k-1"));
    const desk = new RecordingRevaluationDesk([]);
    const reverse = new ReverseLateLandedCostHandler(w.costs, desk, w.journal, w.uow, w.clock);
    await expect(
      reverse.execute(new ReverseLateLandedCostCommand("sh-1", id, "erreur")),
    ).rejects.toBeInstanceOf(CostNotLateError);
    expect(desk.reversedCosts).toEqual([]);
  });

  it("est refusé avant la réception : rien écrit, rien demandé au stock", async () => {
    const w = receivedWorld();
    const row = w.costs.rows.get("sh-1");
    if (row !== undefined) {
      w.costs.rows.set("sh-1", { ...row, shipmentStatus: "arrived" });
    }
    await expect(
      w.addLate.execute(new AddLateLandedCostCommand("sh-1", DUTY, "staff-1", "k-1")),
    ).rejects.toBeInstanceOf(LateCostBeforeReceiptError);
    expect(w.desk.lateCosts).toEqual([]);
    expect(w.costs.rows.get("sh-1")?.costs).toEqual([]);
  });
});
