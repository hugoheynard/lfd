import type { CountScope } from "../../../count/domain/entities/count-state.js";
import { StockDoubt, type StockDoubtSnapshot } from "../../../doubt/domain/entities/stock-doubt.js";
import { StockDoubtRepository } from "../../../doubt/domain/ports/stock-doubt.repository.js";
import { StockGestureLock } from "../../../shared/domain/ports/stock-gesture-lock.js";
import { SalesCostReader, type SalesCost } from "../../../channels/sales-cost.reader.js";
import type { StockDayRange } from "../../../channels/stock-valuation.reader.js";
import { CountCadence, type CountCadenceSnapshot } from "../../domain/entities/count-cadence.js";
import { CountCadenceRepository } from "../../domain/ports/count-cadence.repository.js";
import { LastCounts, type LastCount } from "../../domain/ports/last-counts.js";
import { OpenCountScopes } from "../../domain/ports/open-count-scopes.js";

export class InMemoryDoubts extends StockDoubtRepository {
  readonly rows = new Map<string, StockDoubtSnapshot>();

  openAt(locationId: string, skus?: readonly string[]): Promise<readonly StockDoubt[]> {
    return Promise.resolve(
      [...this.rows.values()]
        .filter((row) => row.locationId === locationId && row.settledAt === null)
        .filter((row) => skus === undefined || skus.includes(row.sku))
        .map((row) => StockDoubt.rehydrate(row)),
    );
  }

  save(doubt: StockDoubt): Promise<void> {
    this.rows.set(doubt.id, doubt.toPersistence());
    return Promise.resolve();
  }
}

/** Le dernier comptage par article, avec la MÊME règle que l'adaptateur : un plus ancien ne remplace rien. */
export class InMemoryLastCounts extends LastCounts {
  readonly rows = new Map<string, LastCount & { readonly countId: string }>();

  at(locationId: string): Promise<readonly LastCount[]> {
    const here = [...this.rows].filter(([key]) => key.startsWith(`${locationId}|`));
    return Promise.resolve(here.map(([, row]) => row));
  }

  record(locationId: string, countId: string, counts: readonly LastCount[]): Promise<void> {
    for (const count of counts) {
      const key = `${locationId}|${count.sku}`;
      const known = this.rows.get(key);
      if (known === undefined || known.countedAt < count.countedAt) {
        this.rows.set(key, { ...count, countId });
      }
    }
    return Promise.resolve();
  }
}

export class InMemoryCadence extends CountCadenceRepository {
  row: CountCadenceSnapshot | null = null;

  load(): Promise<CountCadence> {
    return Promise.resolve(
      this.row === null ? CountCadence.standard() : CountCadence.rehydrate(this.row),
    );
  }

  save(cadence: CountCadence): Promise<void> {
    this.row = cadence.toPersistence();
    return Promise.resolve();
  }
}

export class SettableScopes extends OpenCountScopes {
  readonly scopes: CountScope[] = [];

  at(): Promise<readonly CountScope[]> {
    return Promise.resolve(this.scopes);
  }
}

export class SettableSalesCosts extends SalesCostReader {
  readonly asked: StockDayRange[] = [];
  readonly costs: SalesCost[] = [];

  sell(sku: string, costMillicents: bigint): void {
    const none = { pieces: 0, costMillicents: 0n };
    const sold = { pieces: 1, costMillicents };
    this.costs.push({ sku, online: none, shops: sold, total: sold });
  }

  costsOver(days: StockDayRange): Promise<readonly SalesCost[]> {
    this.asked.push(days);
    return Promise.resolve(this.costs);
  }
}

/** Il note l'ordre des verrous ; la course elle-même se joue en e2e. */
export class RecordingGestureLock extends StockGestureLock {
  readonly held: string[] = [];

  hold(gesture: string): Promise<void> {
    this.held.push(gesture);
    return Promise.resolve();
  }
}
