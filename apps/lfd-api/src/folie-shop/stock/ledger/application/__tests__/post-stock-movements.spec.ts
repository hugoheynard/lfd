import {
  StockBinNotFoundError,
  StockLocationNotFoundError,
} from "../../../location/domain/errors/location-errors.js";
import {
  InvalidStockMoveError,
  InvalidStockQuantityError,
  StockShortageError,
  StockUnitMismatchError,
  StockValueShortageError,
  UnknownStockItemError,
} from "../../domain/errors/ledger-errors.js";
import { VirtualKitNotStockedError } from "../../../kit/domain/errors/kit-errors.js";
import type { StockPostingLine, ValuedEntryLine } from "../../domain/stock-posting-line.js";
import { PostStockMovementsCommand, PostStockMovementsHandler } from "../post-stock-movements.js";
import { ledgerWorld } from "./ledger-doubles.js";
import { InMemoryVirtualKits } from "../../../channels/__tests__/in-memory-virtual-kits.js";

type World = ReturnType<typeof ledgerWorld>;

const SOURCE = { type: "test", id: "t1" };
const W_GEN = { locationId: "w", binId: "w-gen" };
const O_GEN = { locationId: "o", binId: "w-gen" };

function handler(world: World, kits = new InMemoryVirtualKits()): PostStockMovementsHandler {
  return new PostStockMovementsHandler(
    world.locations,
    world.items,
    world.values,
    world.ledger,
    world.variances,
    world.uow,
    world.ids,
    world.clock,
    kits,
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

  it("un kit virtuel n'entre ni ne sort, et le refus se lit sous le verrou de la valeur", async () => {
    const world = ledgerWorld();
    const kits = new InMemoryVirtualKits().declare("BOX", { SKU: 1 });
    const among = kits.among.bind(kits);
    kits.among = (skus) => {
      world.log.calls.push("kits.among");
      return among(skus);
    };
    const command = new PostStockMovementsCommand(SOURCE, [receipt("BOX", 1, 1n)]);
    await expect(handler(world, kits).execute(command)).rejects.toThrow(VirtualKitNotStockedError);
    expect(world.log.calls).toEqual(["values.lockMany", "kits.among"]);
    expect(world.ledger.movements).toEqual([]);
  });

  it("un coût tardif sur un article devenu kit virtuel va en écart, sans refus", async () => {
    const world = ledgerWorld();
    await post(world, receipt("BOX", 1, 1n));
    await post(world, { kind: "exit", reason: "sale", itemRef: "BOX", quantity: 1, place: W_GEN });
    const kits = new InMemoryVirtualKits().declare("BOX", { SKU: 1 });
    await handler(world, kits).execute(
      new PostStockMovementsCommand(SOURCE, [
        {
          ...{ kind: "revaluation", reason: "revaluation", itemRef: "BOX", quantity: 1 },
          ...{ place: W_GEN, amountMillicents: 50n },
        },
      ]),
    );
    expect(world.variances.rows).toMatchObject([{ itemRef: "BOX", amountMillicents: 50n }]);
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

  it("range une pièce réservée : le solde de l'emplacement ne bouge pas, et l'adresse trop courte se nomme", async () => {
    const world = ledgerWorld();
    await post(world, receipt("SKU", 2, 500n));
    world.ledger.reserved.set("w|SKU", 2);
    const move = (quantity: number) =>
      post(world, {
        kind: "move",
        reason: "bin_move",
        itemRef: "SKU",
        quantity,
        from: W_GEN,
        to: { locationId: "w", binId: "w-a1" },
      });
    await move(1);
    expect(world.ledger.onHand.get("w|SKU")).toBe(2);
    expect(world.ledger.levels.get("w|w-a1|SKU")).toBe(1);
    await expect(move(2)).rejects.toThrow(/adresse « GENERAL »/u);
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

describe("PostStockMovementsHandler — les refus ne laissent rien", () => {
  it("une quantité invalide est refusée avant toute lecture ou verrou", async () => {
    const world = ledgerWorld();
    await expect(post(world, receipt("SKU", 0, 0n))).rejects.toBeInstanceOf(
      InvalidStockQuantityError,
    );
    expect(world.log.calls).toEqual([]);
  });

  it("un emplacement inconnu est refusé avant tout verrou", async () => {
    const world = ledgerWorld();
    await expect(
      post(world, { ...receipt("SKU", 1, 0n), place: { locationId: "ghost", binId: "x" } }),
    ).rejects.toBeInstanceOf(StockLocationNotFoundError);
    expect(world.log.calls).toEqual([]);
  });

  it("un déplacement qui ne relie pas ce que sa raison relie est refusé avant tout verrou", async () => {
    const world = ledgerWorld();
    await expect(
      post(world, {
        kind: "move",
        reason: "transfer_out",
        itemRef: "SKU",
        quantity: 1,
        from: W_GEN,
        to: O_GEN,
      }),
    ).rejects.toBeInstanceOf(InvalidStockMoveError);
    expect(world.log.calls).toEqual([]);
    expect(world.ledger.movements).toEqual([]);
  });

  it("sortir un article jamais entré est refusé, sans registre ni valeur écrits", async () => {
    const world = ledgerWorld();
    await expect(
      post(world, { kind: "exit", reason: "sale", itemRef: "GHOST", quantity: 1, place: W_GEN }),
    ).rejects.toBeInstanceOf(UnknownStockItemError);
    expect(world.ledger.movements).toEqual([]);
    expect(world.values.rows.size).toBe(0);
    expect(world.items.rows.size).toBe(0);
  });

  it("une sortie au-delà de la valeur de toute la société est refusée par la valeur, avant le registre", async () => {
    const world = ledgerWorld();
    await post(world, receipt("SKU", 1, 500n));
    world.log.calls.length = 0;
    await expect(
      post(world, { kind: "exit", reason: "sale", itemRef: "SKU", quantity: 2, place: W_GEN }),
    ).rejects.toBeInstanceOf(StockValueShortageError);
    expect(world.log.calls).not.toContain("ledger.record");
    expect(world.values.rows.get("SKU")).toMatchObject({ quantity: 1, valueMillicents: 500n });
  });

  it("une écriture refusée au milieu n'enregistre aucune des valeurs de l'écriture", async () => {
    const world = ledgerWorld();
    await post(world, receipt("A", 1, 100n));
    const before = world.values.rows.get("A");
    await expect(
      post(world, receipt("A", 1, 100n), {
        kind: "exit",
        reason: "sale",
        itemRef: "B",
        quantity: 1,
        place: W_GEN,
      }),
    ).rejects.toBeInstanceOf(UnknownStockItemError);
    expect(world.values.rows.get("A")).toEqual(before);
  });

  it("une sortie dont le solde de l'adresse suffit mais dont l'autre adresse est vide est refusée", async () => {
    const world = ledgerWorld();
    await post(world, receipt("SKU", 2, 200n));
    await expect(
      post(world, {
        kind: "exit",
        reason: "sale",
        itemRef: "SKU",
        quantity: 1,
        place: { locationId: "w", binId: "w-a1" },
      }),
    ).rejects.toBeInstanceOf(StockShortageError);
    expect(world.values.rows.get("SKU")).toMatchObject({ quantity: 2, valueMillicents: 200n });
  });

  it("les identifiants du registre sont distincts d'une jambe à l'autre", async () => {
    const world = ledgerWorld();
    await post(world, receipt("SKU", 2, 100n), receipt("OTHER", 1, 50n));
    await post(world, {
      kind: "move",
      reason: "bin_move",
      itemRef: "SKU",
      quantity: 1,
      from: W_GEN,
      to: { locationId: "w", binId: "w-a1" },
    });
    const ids = world.ledger.movements.map((m) => m.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("la dernière pièce sortie vide la valeur au centime du registre, après plusieurs sorties", async () => {
    const world = ledgerWorld();
    await post(world, receipt("SKU", 3, 1_000n));
    for (let n = 0; n < 3; n += 1) {
      await post(world, {
        kind: "exit",
        reason: "sale",
        itemRef: "SKU",
        quantity: 1,
        place: W_GEN,
      });
    }
    expect(world.values.rows.get("SKU")).toMatchObject({ quantity: 0, valueMillicents: 0n });
    expect(world.ledger.movements.reduce((sum, m) => sum + m.valueMillicents, 0n)).toBe(0n);
  });

  it("une écriture en deux unités sur deux articles neufs crée chacun avec la sienne", async () => {
    const world = ledgerWorld();
    await post(world, { ...receipt("FLOUR", 500, 100n), unit: "gram" }, receipt("MUG", 1, 100n));
    expect(world.items.rows.get("FLOUR")).toMatchObject({ unit: "gram" });
    expect(world.items.rows.get("MUG")).toMatchObject({ unit: "piece" });
  });
});
