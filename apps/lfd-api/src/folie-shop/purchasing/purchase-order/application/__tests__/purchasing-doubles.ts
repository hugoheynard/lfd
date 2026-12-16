import { DirectUnitOfWork } from "../../../../../platform/database/__tests__/direct-unit-of-work.js";
import { FixedIdGenerator } from "../../../../../platform/id/fixed-id-generator.js";
import { InMemoryGestureIntentLedger } from "../../../../../platform/intent/__tests__/in-memory-gesture-intent.ledger.js";
import { OncePerIntent } from "../../../../../platform/intent/once-per-intent.js";
import { RecordingJournal } from "../../../../../platform/journal/__tests__/recording-journal.js";
import { FixedClock } from "../../../../../platform/time/fixed-clock.js";
import { SellableVariantsReader, type Sellability } from "../../../../catalogue/channels/index.js";
import { ActiveWarehousesReader, type ActiveWarehouse } from "../../../../stock/channels/index.js";
import { SeasonNotFoundError } from "../../../planning/season/domain/errors/season-errors.js";
import {
  SupplierPack,
  type SupplierPackSnapshot,
} from "../../../supplier-pack/domain/entities/supplier-pack.js";
import { SupplierPackRepository } from "../../../supplier-pack/domain/ports/supplier-pack.repository.js";
import { Supplier, type SupplierSnapshot } from "../../../supplier/domain/entities/supplier.js";
import { SupplierNameHolders } from "../../../supplier/domain/ports/supplier-name-holders.js";
import { SupplierOpenInvoices } from "../../../supplier/domain/ports/supplier-open-invoices.js";
import { SupplierOpenOrders } from "../../../supplier/domain/ports/supplier-open-orders.js";
import { SupplierOpenReturns } from "../../../supplier/domain/ports/supplier-open-returns.js";
import { SupplierRepository } from "../../../supplier/domain/ports/supplier.repository.js";
import { PurchaseOrder, type PurchaseOrderSnapshot } from "../../domain/entities/purchase-order.js";
import { PurchaseOrderNumbering } from "../../domain/ports/purchase-order-numbering.js";
import { PurchaseOrderRepository } from "../../domain/ports/purchase-order.repository.js";
import { OrderSeasons } from "../../domain/ports/order-seasons.js";
import { SeasonBudgetGate } from "../../domain/ports/season-budget.gate.js";
import { ShippedOrderPieces, type ShippedOrder } from "../../domain/ports/shipped-order-pieces.js";

/**
 * Les doubles des achats : des dépôts en mémoire qui rangent l'instantané et
 * rendent un agrégat NEUF à chaque lecture, et des lecteurs qui CALCULENT sur
 * les mêmes lignes plutôt que de simuler une réponse.
 */

export class InMemorySuppliers extends SupplierRepository {
  readonly rows = new Map<string, SupplierSnapshot>();
  saves = 0;

  load(id: string): Promise<Supplier | null> {
    const row = this.rows.get(id);
    return Promise.resolve(row === undefined ? null : Supplier.rehydrate(row));
  }

  save(supplier: Supplier): Promise<void> {
    this.saves += 1;
    this.rows.set(supplier.id, supplier.toPersistence());
    return Promise.resolve();
  }

  seed(supplier: Supplier): Supplier {
    this.rows.set(supplier.id, supplier.toPersistence());
    return supplier;
  }
}

/** Le nom porté parmi les fournisseurs EN SERVICE du dépôt doublé, sans égard à la casse. */
export class CalculatedNameHolders extends SupplierNameHolders {
  constructor(private readonly suppliers: InMemorySuppliers) {
    super();
  }

  activeHolderOf(name: string): Promise<string | null> {
    const holder = [...this.suppliers.rows.values()].find(
      (row) => row.status === "active" && row.name.toLowerCase() === name.toLowerCase(),
    );
    return Promise.resolve(holder?.id ?? null);
  }
}

export class InMemoryPacks extends SupplierPackRepository {
  readonly rows = new Map<string, SupplierPackSnapshot>();

  load(id: string): Promise<SupplierPack | null> {
    const row = this.rows.get(id);
    return Promise.resolve(row === undefined ? null : SupplierPack.rehydrate(row));
  }

  save(pack: SupplierPack): Promise<void> {
    this.rows.set(pack.id, pack.toPersistence());
    return Promise.resolve();
  }
}

export class InMemoryOrders extends PurchaseOrderRepository {
  readonly rows = new Map<string, PurchaseOrderSnapshot>();
  saves = 0;

  load(id: string): Promise<PurchaseOrder | null> {
    const row = this.rows.get(id);
    return Promise.resolve(row === undefined ? null : PurchaseOrder.rehydrate(row));
  }

  save(order: PurchaseOrder): Promise<void> {
    this.saves += 1;
    this.rows.set(order.id, order.toPersistence());
    return Promise.resolve();
  }
}

/** Les commandes ouvertes, calculées sur le dépôt des commandes doublé. */
export class CalculatedOpenOrders extends SupplierOpenOrders {
  constructor(private readonly orders: InMemoryOrders) {
    super();
  }

  referencesOf(supplierId: string): Promise<readonly string[]> {
    return Promise.resolve(
      [...this.orders.rows.values()]
        .filter(
          (row) =>
            row.supplierId === supplierId && (row.status === "draft" || row.status === "placed"),
        )
        .map((row) => row.reference)
        .sort(),
    );
  }
}

/** Les factures en brouillon de chaque fournisseur, réglées par le test ; aucune par défaut. */
export class SettableOpenInvoices extends SupplierOpenInvoices {
  readonly bySupplier = new Map<string, readonly string[]>();

  numbersOf(supplierId: string): Promise<readonly string[]> {
    return Promise.resolve(this.bySupplier.get(supplierId) ?? []);
  }
}

/** Les retours ouverts de chaque fournisseur, réglés par le test ; aucun par défaut. */
export class SettableOpenReturns extends SupplierOpenReturns {
  readonly bySupplier = new Map<string, readonly string[]>();

  referencesOf(supplierId: string): Promise<readonly string[]> {
    return Promise.resolve(this.bySupplier.get(supplierId) ?? []);
  }
}

/** Ce que les conteneurs emportent de chaque commande, réglé par le test ; rien par défaut. */
export class SettableShippedPieces extends ShippedOrderPieces {
  readonly byOrder = new Map<string, ShippedOrder>();
  readonly held: string[] = [];

  hold(orderId: string): Promise<ShippedOrder> {
    this.held.push(orderId);
    return Promise.resolve(this.byOrder.get(orderId) ?? { pieces: new Map(), shipments: [] });
  }
}

/** Un compteur par année, comme la base. */
export class CountingNumbering extends PurchaseOrderNumbering {
  readonly lasts = new Map<number, number>();

  next(year: number): Promise<number> {
    const next = (this.lasts.get(year) ?? 0) + 1;
    this.lasts.set(year, next);
    return Promise.resolve(next);
  }
}

/** Le catalogue réglé par le test : un SKU absent n'existe pas. */
export class SettableCatalogue extends SellableVariantsReader {
  readonly active = new Set<string>();
  readonly discontinued = new Set<string>();
  readonly asked: (readonly string[])[] = [];

  sellabilityOf(skus: readonly string[]): Promise<ReadonlyMap<string, Sellability>> {
    this.asked.push(skus);
    const known = skus.filter((sku) => this.active.has(sku) || this.discontinued.has(sku));
    return Promise.resolve(
      new Map(
        known.map((sku) => {
          const active = this.active.has(sku);
          return [sku, { active, productPublished: true, sellable: active }];
        }),
      ),
    );
  }
}

/** Les entrepôts en service, réglés par le test. */
export class SettableWarehouses extends ActiveWarehousesReader {
  readonly names = new Map<string, string>();

  namesOf(ids: readonly string[]): Promise<ReadonlyMap<string, string>> {
    return Promise.resolve(
      new Map(
        ids.flatMap((id) => {
          const name = this.names.get(id);
          return name === undefined ? [] : [[id, name] as const];
        }),
      ),
    );
  }

  all(): Promise<readonly ActiveWarehouse[]> {
    return Promise.resolve([...this.names].map(([id, name]) => ({ id, name })));
  }
}

/** Les saisons en service, réglées par le test ; une inconnue se refuse. */
export class SettableSeasons extends OrderSeasons {
  readonly codes = new Map<string, string>();

  openCode(seasonId: string): Promise<string> {
    return this.code(seasonId);
  }

  code(seasonId: string): Promise<string> {
    const code = this.codes.get(seasonId);
    return code === undefined
      ? Promise.reject(new SeasonNotFoundError(seasonId))
      : Promise.resolve(code);
  }
}

/** Le budget, réglé par le test : il laisse passer, ou refuse. */
export class SettableBudgetGate extends SeasonBudgetGate {
  refusal: Error | null = null;
  readonly cleared: string[] = [];

  clear(order: PurchaseOrder): Promise<void> {
    if (this.refusal !== null) {
      return Promise.reject(this.refusal);
    }
    this.cleared.push(order.id);
    return Promise.resolve();
  }
}

/** L'instant du test : une seule constante, que les assertions visent aussi. */
export const NOW = new Date(0);

export function purchasingWorld() {
  const suppliers = new InMemorySuppliers();
  const orders = new InMemoryOrders();
  const clock = new FixedClock(NOW);
  return {
    suppliers,
    names: new CalculatedNameHolders(suppliers),
    packs: new InMemoryPacks(),
    orders,
    openOrders: new CalculatedOpenOrders(orders),
    openInvoices: new SettableOpenInvoices(),
    openReturns: new SettableOpenReturns(),
    shipped: new SettableShippedPieces(),
    numbering: new CountingNumbering(),
    seasons: new SettableSeasons(),
    budget: new SettableBudgetGate(),
    catalogue: new SettableCatalogue(),
    warehouses: new SettableWarehouses(),
    journal: new RecordingJournal(),
    uow: new DirectUnitOfWork(),
    ids: new FixedIdGenerator("pu"),
    clock,
    intents: new OncePerIntent(new InMemoryGestureIntentLedger(), clock),
  };
}

export type PurchasingWorld = ReturnType<typeof purchasingWorld>;
