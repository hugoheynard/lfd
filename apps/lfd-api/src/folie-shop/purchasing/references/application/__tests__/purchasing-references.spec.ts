import { SettableWarehouses } from "../../../purchase-order/application/__tests__/purchasing-doubles.js";
import { CurrencyCode } from "../../../shared/domain/currency-code.js";
import { ListCurrenciesHandler } from "../list-currencies.js";
import { ListDestinationWarehousesHandler } from "../list-destination-warehouses.js";

describe("Ce que les achats proposent à choisir", () => {
  it("les devises acceptées, chacune avec l'exposant qui servira à lire son prix", async () => {
    const listed = await new ListCurrenciesHandler().execute();
    expect(listed).toContainEqual({ code: "JPY", exponent: 0 });
    expect(listed).toContainEqual({ code: "TND", exponent: 3 });
    for (const { code, exponent } of listed) {
      expect(CurrencyCode.of(code).exponent).toBe(exponent);
    }
  });

  it("les entrepôts en service, tels que le stock les publie", async () => {
    const warehouses = new SettableWarehouses();
    warehouses.names.set("w1", "Entrepôt de Lyon");
    expect(await new ListDestinationWarehousesHandler(warehouses).execute()).toEqual([
      { id: "w1", name: "Entrepôt de Lyon" },
    ]);
  });
});
