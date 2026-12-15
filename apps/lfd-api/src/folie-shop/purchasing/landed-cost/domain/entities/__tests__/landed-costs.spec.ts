import type { ShipmentStatus } from "../../../../shipment/domain/entities/shipment.js";
import {
  InvalidCostInvoiceReferenceError,
  InvalidLandedCostAmountError,
  LandedCostNotFoundError,
  LandedCostsClosedError,
  TooManyLandedCostsError,
} from "../../errors/landed-cost-errors.js";
import { LANDED_COST_MAX_CENTS, LandedCosts, type LandedCostInput } from "../landed-costs.js";

const AT = new Date(0);
const FREIGHT: LandedCostInput = {
  id: "c-1",
  kind: "freight",
  amountCents: 125_000,
  invoiceReference: " FRET-77 ",
  allocation: "value",
  addedAt: AT,
};

const costsOf = (shipmentStatus: ShipmentStatus = "in_transit") =>
  LandedCosts.rehydrate({
    shipmentId: "sh-1",
    shipmentReference: "MSKU-1",
    shipmentStatus,
    costs: [],
  });

describe("LandedCosts", () => {
  it("ajoute un frais, sa référence nettoyée", () => {
    const costs = costsOf();
    expect(costs.add(FREIGHT)).toEqual({
      ...FREIGHT,
      invoiceReference: "FRET-77",
      withdrawnAt: null,
    });
    expect(costs.add({ ...FREIGHT, id: "c-2", invoiceReference: " " }).invoiceReference).toBeNull();
  });

  it.each([0, -5, 12.5, LANDED_COST_MAX_CENTS + 1])("refuse un montant de %s", (amountCents) => {
    expect(() => costsOf().add({ ...FREIGHT, amountCents })).toThrow(InvalidLandedCostAmountError);
  });

  it("refuse une référence de facture trop longue", () => {
    expect(() => costsOf().add({ ...FREIGHT, invoiceReference: "x".repeat(65) })).toThrow(
      InvalidCostInvoiceReferenceError,
    );
  });

  it("retire un frais en le gardant écrit, une seule fois", () => {
    const costs = costsOf();
    costs.add(FREIGHT);
    expect(costs.withdraw("c-1", AT)?.id).toBe("c-1");
    expect(costs.withdraw("c-1", AT)).toBeNull();
    expect(costs.toPersistence().costs).toMatchObject([{ amountCents: 125_000, withdrawnAt: AT }]);
    expect(() => costs.withdraw("c-9", AT)).toThrow(LandedCostNotFoundError);
  });

  it("borne le nombre de frais qui comptent : un frais retiré rend sa place", () => {
    const costs = costsOf();
    for (let index = 0; index < 50; index += 1) {
      costs.add({ ...FREIGHT, id: `c-${index}` });
    }
    expect(() => costs.add({ ...FREIGHT, id: "c-50" })).toThrow(TooManyLandedCostsError);
    costs.withdraw("c-0", AT);
    expect(costs.add({ ...FREIGHT, id: "c-50" }).id).toBe("c-50");
  });

  it.each(["received", "cancelled", "lost"] as const)("ne change plus, conteneur %s", (status) => {
    expect(() => costsOf(status).add(FREIGHT)).toThrow(LandedCostsClosedError);
  });
});
