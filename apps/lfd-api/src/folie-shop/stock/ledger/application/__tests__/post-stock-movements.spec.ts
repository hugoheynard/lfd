import { StockBinNotFoundError } from "../../../location/domain/errors/location-errors.js";
import { StockShortageError, StockUnitMismatchError } from "../../domain/errors/ledger-errors.js";
import type { StockPostingLine, ValuedEntryLine } from "../../domain/stock-posting-line.js";
import { PostStockMovementsCommand, PostStockMovementsHandler } from "../post-stock-movements.js";
import { ledgerWorld } from "./ledger-doubles.js";

type World = ReturnType<typeof ledgerWorld>;

const SOURCE = { type: "test", id: "t1" };
const W_GEN = { locationId: "w", binId: "w-gen" };
const O_GEN = { locationId: "o", binId: "w-gen" };

function handler(world: World): PostStockMovementsHandler {
  return new PostStockMovementsHandler(
    world.locations,
    world.items,
    world.values,
    world.ledger,
    world.uow,
    world.ids,
    world.clock,
  );
}

function receipt(itemRef: string, quantity: number, value: bigint): ValuedEntryLine {
  return {
    kind: "entry",
    reason: "receipt",
    itemRef,
    quantity,
    unit: "piece",
    valueMillicents: value,
    place: W_GEN,
  };
}

function post(world: World, ...lines: StockPostingLine[]): Promise<void> {
  return handler(world).execute(new PostStockMovementsCommand(SOURCE, lines));
}

describe("PostStockMovementsHandler", () => {
  it("verrouille la valeur d'abord, dans l'ordre des SKU, puis écrit le registre et la valeur", async () => {
    const world = ledgerWorld();
    await post(world, receipt("SKU-B", 1, 100n), receipt("SKU-A", 2, 300n));
    expect(world.values.lockOrders).toEqual([["SKU-A", "SKU-B"]]);
    expect(world.log.calls).toEqual([
      "values.lockMany",
      "items.loadMany",
      "items.add",
      "ledger.record",
      "values.save",
    ]);
    expect(world.items.rows.get("SKU-A")).toMatchObject({ unit: "piece" });
    expect(world.values.rows.get("SKU-A")).toMatchObject({ quantity: 2, valueMillicents: 300n });
  });

  it("le registre et la valeur disent la même somme, déplacement compris", async () => {
    const world = ledgerWorld();
    await post(world, receipt("SKU", 3, 1_000n));
    await post(world, {
      kind: "move",
      reason: "allocate",
      itemRef: "SKU",
      quantity: 1,
      from: W_GEN,
      to: O_GEN,
    });
    await post(world, { kind: "exit", reason: "sale", itemRef: "SKU", quantity: 1, place: O_GEN });
    const sum = world.ledger.movements.reduce((total, m) => total + m.valueMillicents, 0n);
    expect(world.values.rows.get("SKU")).toMatchObject({ quantity: 2, valueMillicents: sum });
    expect(sum).toBe(667n);
  });

  it("une sortie au-delà du physique est refusée en nommant l'emplacement, et la valeur n'est pas enregistrée", async () => {
    const world = ledgerWorld();
    await post(world, receipt("SKU", 1, 500n));
    await post(world, {
      kind: "move",
      reason: "allocate",
      itemRef: "SKU",
      quantity: 1,
      from: W_GEN,
      to: O_GEN,
    });
    await expect(
      post(world, { kind: "exit", reason: "write_off", itemRef: "SKU", quantity: 1, place: W_GEN }),
    ).rejects.toThrow(StockShortageError);
    await expect(
      post(world, { kind: "exit", reason: "write_off", itemRef: "SKU", quantity: 1, place: W_GEN }),
    ).rejects.toThrow(/Il ne reste que 0 « SKU » de libre à « Entrepôt de Lyon »/u);
    expect(world.values.rows.get("SKU")).toMatchObject({ quantity: 1, valueMillicents: 500n });
  });

  it("refuse une adresse qui n'est pas celle de l'emplacement, avant tout verrou", async () => {
    const world = ledgerWorld();
    await expect(
      post(world, { ...receipt("SKU", 1, 0n), place: { locationId: "w", binId: "ailleurs" } }),
    ).rejects.toThrow(StockBinNotFoundError);
    expect(world.log.calls).toEqual([]);
  });

  it("refuse une entrée dans une autre unité que celle de l'article, sans rien écrire", async () => {
    const world = ledgerWorld();
    await post(world, receipt("SKU", 1, 0n));
    world.log.calls.length = 0;
    await expect(post(world, { ...receipt("SKU", 5, 0n), unit: "gram" })).rejects.toThrow(
      StockUnitMismatchError,
    );
    expect(world.log.calls).toEqual(["values.lockMany", "items.loadMany"]);
  });
});
