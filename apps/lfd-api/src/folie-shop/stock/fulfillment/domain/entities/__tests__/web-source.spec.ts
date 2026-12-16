import { StockLocation } from "../../../../location/domain/entities/stock-location.js";
import { InvalidWebSourceError, NotAShopSourceError } from "../../errors/source-errors.js";
import { WebSource, type WebSourceSettings } from "../web-source.js";

const shop = StockLocation.openShop({ id: "s", name: "Boutique", binId: "s-gen" });
const settings = (overrides: Partial<WebSourceSettings> = {}): WebSourceSettings => ({
  ...{ pickup: true, shipping: true, priority: 1, safetyStock: 2 },
  ...overrides,
});

describe("WebSource — ce qu'une boutique ouvre au web", () => {
  it("naît fermée, avec deux pièces de sécurité", () => {
    expect(WebSource.closed("s").settings).toEqual({
      ...{ pickup: false, shipping: false, priority: 1, safetyStock: 2 },
    });
  });

  it("se règle, et dit quand rien ne change", () => {
    const source = WebSource.closed("s");
    expect(source.configure(shop, settings())).toBe(true);
    expect(source.configure(shop, settings())).toBe(false);
    for (const change of [
      { pickup: false },
      { shipping: false },
      { priority: 2 },
      { safetyStock: 0 },
    ]) {
      expect(WebSource.rehydrate("s", settings()).configure(shop, settings(change))).toBe(true);
    }
  });

  it.each([
    ["une sécurité négative", { safetyStock: -1 }],
    ["une sécurité à virgule", { safetyStock: 1.5 }],
    ["une sécurité démesurée", { safetyStock: 10_001 }],
    ["une priorité nulle", { priority: 0 }],
    ["une priorité démesurée", { priority: 1_001 }],
  ])("refuse %s, sans rien changer", (_, change) => {
    const source = WebSource.closed("s");
    expect(() => source.configure(shop, settings(change))).toThrow(InvalidWebSourceError);
    expect(source.settings.pickup).toBe(false);
  });

  it("seule une boutique en service s'ouvre ; archivée, elle peut encore se fermer", () => {
    const warehouse = StockLocation.openWarehouse({ id: "w", name: "Entrepôt", binId: "w-gen" });
    expect(() => WebSource.closed("w").configure(warehouse, settings())).toThrow(
      NotAShopSourceError,
    );
    const archived = StockLocation.rehydrate({ ...shop.toPersistence(), status: "archived" });
    const source = WebSource.rehydrate("s", settings());
    expect(() => source.configure(archived, settings({ priority: 2 }))).toThrow("rouvrez-la");
    expect(source.configure(archived, settings({ pickup: false, shipping: false }))).toBe(true);
  });
});
