import { ShipmentNotFoundError } from "../../../shipment/domain/errors/shipment-errors.js";
import { shipmentWorld } from "../../../shipment/application/__tests__/shipment-doubles.js";
import { LandedCosts, type LandedCostsSnapshot } from "../../domain/entities/landed-costs.js";
import { LandedCostsRepository } from "../../domain/ports/landed-costs.repository.js";
import { AddLandedCostCommand, AddLandedCostHandler } from "../add-landed-cost.js";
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
