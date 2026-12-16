import { StockLocation } from "../../../../location/domain/entities/stock-location.js";
import { StockLocationNotActiveError } from "../../../../location/domain/errors/location-errors.js";
import {
  InvalidReplenishmentLevelsError,
  NotAPointOfSaleError,
} from "../../errors/replenishment-errors.js";
import { ReplenishmentLevels } from "../replenishment-levels.js";
import { ReplenishmentRule } from "../replenishment-rule.js";

const warehouse = StockLocation.openWarehouse({ id: "w", name: "Entrepôt", binId: "w-gen" });
const shop = StockLocation.openShop({ id: "s", name: "Boutique", binId: "s-gen" });
const online = StockLocation.openOnline({ id: "o", name: "En ligne", host: warehouse });

describe("ReplenishmentRule", () => {
  it.each([
    ["négatif", -1, 3],
    ["au-dessus de la cible", 4, 3],
    ["pas entier", 1.5, 3],
    ["cible pas entière", 1, 2.5],
    ["cible au-delà d'un entier de la base", 1, 2_147_483_648],
  ])("refuse un minimum %s", (_why, minimum, target) => {
    expect(() => ReplenishmentRule.set(shop, "TEE", { minimum, target })).toThrow(
      InvalidReplenishmentLevelsError,
    );
  });

  it("accepte les bords : zéro, et un minimum égal à la cible", () => {
    expect(ReplenishmentRule.set(shop, "TEE", { minimum: 0, target: 0 }).sku).toBe("TEE");
    expect(ReplenishmentRule.set(online, "TEE", { minimum: 3, target: 3 }).locationId).toBe("o");
  });

  it("ne se pose que là où l'on vend, sur un emplacement en service", () => {
    const levels = { minimum: 1, target: 2 };
    expect(() => ReplenishmentRule.set(warehouse, "TEE", levels)).toThrow(NotAPointOfSaleError);
    const closed = StockLocation.rehydrate({ ...shop.toPersistence(), status: "archived" });
    expect(() => ReplenishmentRule.set(closed, "TEE", levels)).toThrow(StockLocationNotActiveError);
  });

  it("ne change rien s'il est déjà le même ; retiré, le reposer le remet en vigueur", () => {
    const rule = ReplenishmentRule.set(shop, "TEE", { minimum: 1, target: 2 });
    expect(rule.change(shop, { minimum: 1, target: 2 })).toBe(false);
    expect(rule.withdraw(new Date(0))).toBe(true);
    expect(rule.withdraw(new Date(1))).toBe(false);
    expect(rule.toPersistence().withdrawnAt).toEqual(new Date(0));
    expect(rule.change(shop, { minimum: 1, target: 2 })).toBe(true);
    expect(rule.toPersistence()).toMatchObject({ minimum: 1, target: 2, withdrawnAt: null });
  });
});

describe("ReplenishmentLevels.shortfall", () => {
  const levels = ReplenishmentLevels.of("TEE", { minimum: 5, target: 12 });

  it("compte une seule fois le disponible, l'en-route et le brouillon", () => {
    expect(levels.shortfall({ available: 1, incoming: 2, drafted: 1 })).toEqual({
      toMinimum: 1,
      toTarget: 8,
    });
  });

  it("au minimum exactement, ne demande rien", () => {
    expect(levels.shortfall({ available: 2, incoming: 2, drafted: 1 })).toBeNull();
  });
});
