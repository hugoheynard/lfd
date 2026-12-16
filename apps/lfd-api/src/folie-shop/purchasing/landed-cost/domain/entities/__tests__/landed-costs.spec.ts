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
      late: false,
      reversal: null,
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

describe("LandedCosts : les frontières", () => {
  it.each([1, LANDED_COST_MAX_CENTS])(
    "accepte %s centimes, les deux bornes incluses",
    (amountCents) => {
      expect(costsOf().add({ ...FREIGHT, amountCents }).amountCents).toBe(amountCents);
    },
  );

  it.each([Number.NaN, Number.POSITIVE_INFINITY, Number.MIN_SAFE_INTEGER])(
    "refuse un montant de %s, sans rien ajouter",
    (amountCents) => {
      const costs = costsOf();
      expect(() => costs.add({ ...FREIGHT, amountCents })).toThrow(InvalidLandedCostAmountError);
      expect(costs.toPersistence().costs).toEqual([]);
    },
  );

  it("garde une référence de 64 caractères, la nettoie avant de la mesurer", () => {
    expect(
      costsOf().add({ ...FREIGHT, invoiceReference: "x".repeat(64) }).invoiceReference,
    ).toHaveLength(64);
    expect(
      costsOf().add({ ...FREIGHT, invoiceReference: ` ${"x".repeat(64)} ` }).invoiceReference,
    ).toHaveLength(64);
    expect(costsOf().add({ ...FREIGHT, invoiceReference: null }).invoiceReference).toBeNull();
  });

  it.each(["planned", "in_transit", "arrived"] as const)(
    "compte encore, conteneur %s",
    (status) => {
      const costs = costsOf(status);
      costs.add(FREIGHT);
      expect(costs.withdraw("c-1", AT)).not.toBeNull();
    },
  );

  // Un frais déjà retiré se redit sans erreur, même une fois le conteneur
  // réceptionné ; un frais qui compte, lui, ne se retire plus après.
  it.each(["received", "cancelled", "lost"] as const)(
    "conteneur %s : un frais qui compte ne se retire plus, un frais retiré se redit",
    (status) => {
      const costs = LandedCosts.rehydrate({
        shipmentId: "sh-1",
        shipmentReference: "MSKU-1",
        shipmentStatus: status,
        costs: [
          { ...FREIGHT, withdrawnAt: null, late: false, reversal: null },
          { ...FREIGHT, id: "c-2", withdrawnAt: AT, late: false, reversal: null },
        ],
      });
      expect(() => costs.withdraw("c-1", AT)).toThrow(LandedCostsClosedError);
      expect(costs.withdraw("c-2", new Date(1))).toBeNull();
      expect(costs.toPersistence().costs).toMatchObject([
        { id: "c-1", withdrawnAt: null },
        { id: "c-2", withdrawnAt: AT },
      ]);
    },
  );

  it("garde la date du premier retrait, pas celle du second", () => {
    const costs = costsOf();
    costs.add(FREIGHT);
    costs.withdraw("c-1", AT);
    costs.withdraw("c-1", new Date(99));
    expect(costs.toPersistence().costs[0]?.withdrawnAt).toEqual(AT);
  });

  it("garde chaque mode de répartition tel que saisi, sans le recalculer", () => {
    const costs = costsOf();
    expect(costs.add({ ...FREIGHT, allocation: "pieces" }).allocation).toBe("pieces");
    expect(costs.add({ ...FREIGHT, id: "c-2", allocation: "value" }).allocation).toBe("value");
  });

  it("retirer un frais n'en change aucun autre", () => {
    const costs = costsOf();
    costs.add(FREIGHT);
    costs.add({ ...FREIGHT, id: "c-2", amountCents: 7 });
    costs.withdraw("c-2", AT);
    expect(costs.toPersistence().costs).toMatchObject([
      { id: "c-1", amountCents: 125_000, withdrawnAt: null },
      { id: "c-2", amountCents: 7, withdrawnAt: AT },
    ]);
  });
});
