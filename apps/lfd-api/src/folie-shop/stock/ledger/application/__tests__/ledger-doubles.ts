import { DirectUnitOfWork } from "../../../../../platform/database/__tests__/direct-unit-of-work.js";
import { FixedIdGenerator } from "../../../../../platform/id/fixed-id-generator.js";
import { FixedClock } from "../../../../../platform/time/fixed-clock.js";
import { StockLocation } from "../../../location/domain/entities/stock-location.js";
import { InMemoryStockLocations } from "../../../location/application/__tests__/location-doubles.js";
import { StockItem, type StockItemSnapshot } from "../../domain/entities/stock-item.js";
import { StockValue, type StockValueSnapshot } from "../../domain/entities/stock-value.js";
import { staysInLocation } from "../../domain/movement-reasons.js";
import { CostVariances } from "../../domain/ports/cost-variances.js";
import {
  SourceMovementsReader,
  type SourceMovement,
} from "../../domain/ports/source-movements.reader.js";
import { SourceVariancesReader } from "../../domain/ports/source-variances.reader.js";
import { StockItems } from "../../domain/ports/stock-items.js";
import { StockLedger, type StockShortage } from "../../domain/ports/stock-ledger.js";
import { StockValues } from "../../domain/ports/stock-values.js";
import type {
  CostVariance,
  StockMovement,
  StockPostingSource,
} from "../../domain/stock-posting-line.js";

/** L'ordre dans lequel les ports ont été appelés : l'orchestration se lit ici. */
export class CallLog {
  readonly calls: string[] = [];
}

export class InMemoryStockItems extends StockItems {
  readonly rows = new Map<string, StockItemSnapshot>();

  constructor(private readonly log: CallLog) {
    super();
  }

  loadMany(itemRefs: readonly string[]): Promise<ReadonlyMap<string, StockItem>> {
    this.log.calls.push("items.loadMany");
    const found = itemRefs.flatMap((ref) => {
      const row = this.rows.get(ref);
      return row === undefined ? [] : [[ref, StockItem.rehydrate(row)] as const];
    });
    return Promise.resolve(new Map(found));
  }

  add(items: readonly StockItem[]): Promise<void> {
    this.log.calls.push("items.add");
    for (const item of items) {
      this.rows.set(item.itemRef, item.toPersistence());
    }
    return Promise.resolve();
  }
}

export class InMemoryStockValues extends StockValues {
  readonly rows = new Map<string, StockValueSnapshot>();
  readonly lockOrders: (readonly string[])[] = [];

  constructor(private readonly log: CallLog) {
    super();
  }

  lockMany(itemRefs: readonly string[]): Promise<ReadonlyMap<string, StockValue>> {
    this.log.calls.push("values.lockMany");
    this.lockOrders.push(itemRefs);
    return Promise.resolve(
      new Map(
        itemRefs.map((ref) => {
          const row = this.rows.get(ref);
          return [ref, row === undefined ? StockValue.empty(ref) : StockValue.rehydrate(row)];
        }),
      ),
    );
  }

  save(values: readonly StockValue[]): Promise<void> {
    this.log.calls.push("values.save");
    for (const value of values) {
      this.rows.set(value.itemRef, value.toPersistence());
    }
    return Promise.resolve();
  }
}

/**
 * Le registre et les soldes en mémoire, avec la MÊME règle que l'adaptateur :
 * une sortie ne passe que si l'adresse garde un physique positif et
 * l'emplacement au moins son réservé. Il calcule, il ne simule pas.
 */
export class InMemoryStockLedger extends StockLedger {
  readonly movements: StockMovement[] = [];
  readonly written: (StockMovement & { readonly source: StockPostingSource })[] = [];
  readonly levels = new Map<string, number>();
  readonly onHand = new Map<string, number>();
  readonly reserved = new Map<string, number>();

  constructor(private readonly log: CallLog) {
    super();
  }

  record(
    source: StockPostingSource,
    movements: readonly StockMovement[],
  ): Promise<StockShortage | null> {
    this.log.calls.push("ledger.record");
    this.movements.push(...movements);
    this.written.push(...movements.map((movement) => ({ ...movement, source })));
    for (const movement of movements) {
      const level = `${movement.locationId}|${movement.binId}|${movement.itemRef}`;
      const at = `${movement.locationId}|${movement.itemRef}`;
      const atBin = (this.levels.get(level) ?? 0) + movement.delta;
      const atLocation =
        (this.onHand.get(at) ?? 0) + (staysInLocation(movement.reason) ? 0 : movement.delta);
      const reserved = this.reserved.get(at) ?? 0;
      const overReserved = !staysInLocation(movement.reason) && atLocation < reserved;
      if (atBin < 0 || overReserved) {
        const available =
          atBin < 0 ? (this.levels.get(level) ?? 0) : (this.onHand.get(at) ?? 0) - reserved;
        return Promise.resolve({
          itemRef: movement.itemRef,
          locationId: movement.locationId,
          binId: atBin < 0 ? movement.binId : undefined,
          available,
        });
      }
      this.levels.set(level, atBin);
      this.onHand.set(at, atLocation);
    }
    return Promise.resolve(null);
  }
}

/** Les écarts de coût écrits, avec la source de leur geste. */
export class InMemoryCostVariances extends CostVariances {
  readonly rows: (CostVariance & { readonly source: StockPostingSource })[] = [];

  add(source: StockPostingSource, variances: readonly CostVariance[]): Promise<void> {
    this.rows.push(...variances.map((variance) => ({ ...variance, source })));
    return Promise.resolve();
  }
}

const sameSource = (a: StockPostingSource, b: StockPostingSource): boolean =>
  a.type === b.type && a.id === b.id;

/** Ce qu'un geste a écrit, lu sur le registre doublé. */
export class CalculatedSourceMovements extends SourceMovementsReader {
  constructor(private readonly ledger: InMemoryStockLedger) {
    super();
  }

  of(source: StockPostingSource): Promise<readonly SourceMovement[]> {
    return Promise.resolve(this.ledger.written.filter((row) => sameSource(row.source, source)));
  }
}

export class CalculatedSourceVariances extends SourceVariancesReader {
  constructor(private readonly variances: InMemoryCostVariances) {
    super();
  }

  of(source: StockPostingSource): Promise<readonly Omit<CostVariance, "id">[]> {
    return Promise.resolve(this.variances.rows.filter((row) => sameSource(row.source, source)));
  }
}

export function ledgerWorld() {
  const log = new CallLog();
  const locations = new InMemoryStockLocations();
  const warehouse = StockLocation.openWarehouse({
    id: "w",
    name: "Entrepôt de Lyon",
    binId: "w-gen",
  });
  warehouse.addBin("w-a1", "A-1");
  locations.seed(warehouse);
  locations.seed(StockLocation.openOnline({ id: "o", name: "En ligne", host: warehouse }));
  const ledger = new InMemoryStockLedger(log);
  const variances = new InMemoryCostVariances();
  return {
    log,
    locations,
    items: new InMemoryStockItems(log),
    values: new InMemoryStockValues(log),
    ledger,
    variances,
    sourceMovements: new CalculatedSourceMovements(ledger),
    sourceVariances: new CalculatedSourceVariances(variances),
    uow: new DirectUnitOfWork(),
    ids: new FixedIdGenerator("mv"),
    clock: new FixedClock(new Date(0)),
  };
}
