import { postingWorld } from "../../../../ledger/domain/services/__tests__/stock-posting-fixtures.js";
import {
  StockBinNotFoundError,
  StockLocationNotActiveError,
} from "../../../../location/domain/errors/location-errors.js";
import {
  ArchivedKitRecipeError,
  InvalidKitQuantityError,
  KitAssemblyPlaceError,
  VirtualKitNotAssembledError,
} from "../../errors/kit-order-errors.js";
import { KitOrder, type KitOrderInput } from "../kit-order.js";
import { declared } from "./kit-fixtures.js";

const { warehouse, shop, online } = postingWorld();

const input = (overrides: Partial<KitOrderInput> = {}): KitOrderInput => ({
  ...{ id: "k1", reference: "KIT-2000-0001", recipe: declared(), location: warehouse },
  ...{ binId: "w-a1", quantity: 3, by: "ana", at: new Date(0) },
  ...overrides,
});

describe("Un assemblage", () => {
  it("sort les composants de tous les kits, et les fait entrer à la même adresse", () => {
    const order = KitOrder.assemble(input());
    expect(order.leaving).toEqual([
      { sku: "MUG", quantity: 3 },
      { sku: "TEE", quantity: 6 },
    ]);
    expect(order.entering).toEqual([{ sku: "BOX", quantity: 3 }]);
    expect(order.toPersistence()).toMatchObject({ binCode: "A-1", locationId: "w" });
  });

  it("désassemblé, c'est l'inverse ; une recette archivée défait encore, mais n'assemble plus", () => {
    const recipe = declared();
    recipe.archive(new Date(1));
    const order = KitOrder.disassemble(input({ recipe }));
    expect(order.leaving).toEqual([{ sku: "BOX", quantity: 3 }]);
    expect(order.entering).toHaveLength(2);
    expect(() => KitOrder.assemble(input({ recipe }))).toThrow(ArchivedKitRecipeError);
  });

  it("refuse un kit virtuel dans les deux sens", () => {
    const recipe = declared({ mode: "virtual" });
    expect(() => KitOrder.assemble(input({ recipe }))).toThrow(VirtualKitNotAssembledError);
    expect(() => KitOrder.disassemble(input({ recipe }))).toThrow(VirtualKitNotAssembledError);
  });

  it("ne se fait que dans un entrepôt en service, à une de ses adresses", () => {
    expect(() => KitOrder.assemble(input({ location: shop, binId: "s-gen" }))).toThrow(
      KitAssemblyPlaceError,
    );
    expect(() => KitOrder.assemble(input({ location: online }))).toThrow(KitAssemblyPlaceError);
    expect(() => KitOrder.assemble(input({ binId: "s-gen" }))).toThrow(StockBinNotFoundError);
    const closed = postingWorld().warehouse;
    closed.archive({ holdsStock: false, activeHosted: [], incomingTransfers: [] });
    expect(() => KitOrder.assemble(input({ location: closed }))).toThrow(
      StockLocationNotActiveError,
    );
  });

  it.each([0, -1, 1.5, 100_001])("refuse %s kits", (quantity) => {
    expect(() => KitOrder.assemble(input({ quantity }))).toThrow(InvalidKitQuantityError);
  });
});
