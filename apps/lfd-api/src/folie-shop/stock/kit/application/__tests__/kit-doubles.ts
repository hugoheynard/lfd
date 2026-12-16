import { SellableVariantsReader, type Sellability } from "../../../../catalogue/channels/index.js";
import {
  IncomingStockReader,
  type IncomingStock,
} from "../../../channels/incoming-stock.reader.js";
import type { CallLog } from "../../../ledger/application/__tests__/ledger-doubles.js";
import { StockGestureLock } from "../../../shared/domain/ports/stock-gesture-lock.js";
import { statementWorld } from "../../../surplus/application/__tests__/statement-doubles.js";
import { FreeStock } from "../../../write-off/application/write-off-support.js";
import type { KitOrder, KitOrderSnapshot } from "../../domain/entities/kit-order.js";
import { KitRecipe, type KitRecipeSnapshot } from "../../domain/entities/kit-recipe.js";
import { KitHoldingsReader, type KitHoldings } from "../../domain/ports/kit-holdings.reader.js";
import { KitOrderRepository } from "../../domain/ports/kit-order.repository.js";
import { KitRecipeReader, type KitRecipeFilter } from "../../domain/ports/kit-recipe.reader.js";
import { KitRecipeRepository } from "../../domain/ports/kit-recipe.repository.js";
import { ArchiveKitRecipeHandler } from "../archive-kit-recipe.js";
import { AssembleKitHandler } from "../assemble-kit.js";
import { DeclareKitRecipeHandler } from "../declare-kit-recipe.js";
import { DisassembleKitHandler } from "../disassemble-kit.js";
import { KitAssembler } from "../kit-assembler.js";
import { KitStandings } from "../kit-standing.js";

export class InMemoryKitRecipes extends KitRecipeRepository {
  readonly rows = new Map<string, KitRecipeSnapshot>();

  load(id: string): Promise<KitRecipe | null> {
    const row = this.rows.get(id);
    return Promise.resolve(row === undefined ? null : KitRecipe.rehydrate(row));
  }

  save(recipe: KitRecipe): Promise<void> {
    this.rows.set(recipe.id, recipe.toPersistence());
    return Promise.resolve();
  }
}

/** Lit ce que le dépôt doublé tient. */
export class CalculatedKitRecipes extends KitRecipeReader {
  constructor(private readonly recipes: InMemoryKitRecipes) {
    super();
  }

  list({ status, mode, kitSkus, componentSkus }: KitRecipeFilter) {
    return Promise.resolve(
      [...this.recipes.rows.values()].filter(
        (row) =>
          (status === undefined || row.status === status) &&
          (mode === undefined || row.mode === mode) &&
          (kitSkus === undefined || kitSkus.includes(row.kitSku)) &&
          (componentSkus === undefined ||
            row.components.some(({ sku }) => componentSkus.includes(sku))),
      ),
    );
  }

  one(id: string): Promise<KitRecipeSnapshot | null> {
    return Promise.resolve(this.recipes.rows.get(id) ?? null);
  }
}

class InMemoryKitOrders extends KitOrderRepository {
  readonly rows: KitOrderSnapshot[] = [];

  add(order: KitOrder): Promise<void> {
    this.rows.push(order.toPersistence());
    return Promise.resolve();
  }
}

class SettableHoldings extends KitHoldingsReader {
  current: KitHoldings = { pieces: [], replenishedAt: [], discrepanciesAt: [] };

  constructor(private readonly log: CallLog) {
    super();
  }

  of(): Promise<KitHoldings> {
    this.log.calls.push("holdings.of");
    return Promise.resolve(this.current);
  }
}

class SettableIncoming extends IncomingStockReader {
  readonly rows: IncomingStock[] = [];

  incomingOf(skus: readonly string[]): Promise<ReadonlyMap<string, readonly IncomingStock[]>> {
    return Promise.resolve(
      new Map(skus.map((sku) => [sku, this.rows.filter((row) => row.sku === sku)])),
    );
  }
}

class RecordingLock extends StockGestureLock {
  constructor(private readonly log: CallLog) {
    super();
  }

  hold(gesture: string): Promise<void> {
    this.log.calls.push(`lock:${gesture}`);
    return Promise.resolve();
  }
}

class EveryVariantBut extends SellableVariantsReader {
  constructor(private readonly unknown: string) {
    super();
  }

  sellabilityOf(skus: readonly string[]): Promise<ReadonlyMap<string, Sellability>> {
    const sellable = { active: true, productPublished: true, sellable: true };
    return Promise.resolve(
      new Map(skus.filter((sku) => sku !== this.unknown).map((sku) => [sku, sellable])),
    );
  }
}

/** Les kits, sur le monde des constats : l'entrepôt `w`, ses soldes, ses promesses. */
export function kitWorld() {
  const stock = statementWorld();
  const { reserved, reservations, values, shelves, postings, clock, locations } = stock;
  const { numbering, journal, uow, ids, intents, log } = stock;
  const recipes = new InMemoryKitRecipes();
  const orders = new InMemoryKitOrders();
  const holdings = new SettableHoldings(log);
  const incoming = new SettableIncoming();
  const standings = new KitStandings(
    ...([new CalculatedKitRecipes(recipes), new EveryVariantBut("GHOST")] as const),
    ...([holdings, incoming, values] as const),
  );
  const assembler = new KitAssembler(
    ...([recipes, orders, locations, numbering, values] as const),
    new FreeStock(reserved, reservations, values, shelves, postings, clock),
    ...([postings, journal, ids, clock] as const),
  );
  return {
    ...{ ...stock, recipes, orders, holdings, incoming },
    declare: new DeclareKitRecipeHandler(
      ...([recipes, standings, new RecordingLock(log), journal, uow, ids, clock, intents] as const),
    ),
    archive: new ArchiveKitRecipeHandler(recipes, journal, uow, clock),
    assemble: new AssembleKitHandler(assembler, uow, intents),
    disassemble: new DisassembleKitHandler(assembler, uow, intents),
    /** Des pièces à une adresse de l'entrepôt, avec leur solde et leur valeur. */
    put: (sku: string, quantity: number, value: bigint, binId = "w-gen", picked = 0): void => {
      reservations.stock("w", sku, quantity);
      shelves.put(binId, sku, [{ locationId: "w", onHand: quantity, picked }]);
      stock.value(sku, quantity, value);
    },
  };
}
