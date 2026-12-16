import type { StoredDocument } from "../../../../../platform/storage/document-store.js";
import { ProductionDocumentStore } from "../../../../../platform/storage/production-document-store.js";
import {
  VariantClassificationReader,
  VariantSnapshotReader,
  type VariantClassification,
  type VariantSnapshot,
} from "../../../../catalogue/channels/index.js";
import {
  shipmentWorld,
  type InMemoryShipments,
} from "../../../shipment/application/__tests__/shipment-doubles.js";
import { plannedShipment } from "../../../shipment/domain/entities/__tests__/shipment-fixtures.js";
import {
  ShippableItemsReader,
  type ShippableItem,
} from "../../../shipment/domain/ports/shippable-items.js";
import { declaredSupplier } from "../../../supplier/domain/entities/__tests__/supplier-fixtures.js";
import type { PackingList } from "../../domain/entities/packing-list.js";
import { PackingListLayouts } from "../../domain/ports/packing-list-layouts.js";
import { PackingListRepository } from "../../domain/ports/packing-list.repository.js";
import { ITEMS } from "../../domain/services/__tests__/packing-list-fixtures.js";
import type { PackingListLayout } from "../../domain/value-objects/packing-list-layout.js";
import { CsvPackingListDocumentReader } from "../../infrastructure/documents/csv-packing-list-document.reader.js";
import { SniffedPackingListDocumentReader } from "../../infrastructure/documents/sniffed-packing-list-document.reader.js";
import { XlsxPackingListDocumentReader } from "../../infrastructure/documents/xlsx-packing-list-document.reader.js";
import { PackingListAnalyser, type PackingListSubmission } from "../packing-list-analysis.js";
import { ImportPackingListHandler } from "../import-packing-list.js";

/**
 * Les articles du fournisseur, lus sur les mêmes lignes que le verrou doublé,
 * avec la règle de l'adaptateur : une commande soldée n'y est que par ce que le
 * conteneur en emporte.
 */
class ItemsOfSupplier extends ShippableItemsReader {
  constructor(
    private readonly items: ReadonlyMap<string, ShippableItem>,
    private readonly shipments: InMemoryShipments,
  ) {
    super();
  }

  ofSupplier(supplierId: string, shipmentId: string | null): Promise<readonly ShippableItem[]> {
    const lines = this.shipments.rows.get(shipmentId ?? "")?.lines ?? [];
    return Promise.resolve(
      [...this.items.values()]
        .filter((item) => item.supplierId === supplierId)
        .map((item) => ({
          ...item,
          carriedHere: lines.find((line) => line.orderItemId === item.orderItemId)?.pieces ?? 0,
        }))
        .filter(
          ({ orderStatus, carriedHere }) =>
            orderStatus === "placed" || (orderStatus === "closed" && carriedHere > 0),
        ),
    );
  }
}

/** Un catalogue qui ne sait rien de plus que le SKU : le rattachement par code suffit ici. */
class SilentClassifications extends VariantClassificationReader {
  classificationsOf(): Promise<ReadonlyMap<string, VariantClassification>> {
    return Promise.resolve(new Map());
  }
}

class SilentSnapshots extends VariantSnapshotReader {
  snapshotsOf(): Promise<ReadonlyMap<string, VariantSnapshot>> {
    return Promise.resolve(new Map());
  }
}

class KeptLayouts extends PackingListLayouts {
  readonly kept = new Map<string, PackingListLayout>();

  of(supplierId: string): Promise<PackingListLayout | null> {
    return Promise.resolve(this.kept.get(supplierId) ?? null);
  }

  keep(supplierId: string, layout: PackingListLayout): Promise<void> {
    this.kept.set(supplierId, layout);
    return Promise.resolve();
  }
}

class RecordedLists extends PackingListRepository {
  readonly lists: PackingList[] = [];
  failure: Error | null = null;

  replaceWith(list: PackingList): Promise<void> {
    if (this.failure !== null) {
      return Promise.reject(this.failure);
    }
    this.lists.push(list);
    return Promise.resolve();
  }
}

class MemoryBucket extends ProductionDocumentStore {
  readonly objects = new Map<string, StoredDocument>();

  save(key: string, document: StoredDocument): Promise<string> {
    this.objects.set(key, document);
    return Promise.resolve(key);
  }

  read(key: string): Promise<Buffer> {
    const bytes = this.objects.get(key)?.bytes;
    return bytes === undefined ? Promise.reject(new Error(key)) : Promise.resolve(bytes);
  }

  readIfPresent(key: string): Promise<Buffer | null> {
    return Promise.resolve(this.objects.get(key)?.bytes ?? null);
  }

  delete(key: string): Promise<void> {
    this.objects.delete(key);
    return Promise.resolve();
  }
}

export const COLUMNS = {
  carton: "CTN",
  pieces: "QTY",
  code: "SKU",
  supplierReference: null,
  size: null,
  colour: null,
};

/** Un conteneur prévu, un fournisseur, ses articles à expédier, et l'import câblé dessus. */
export function packingListWorld() {
  const w = shipmentWorld();
  w.suppliers.seed(declaredSupplier());
  w.shipments.seed(plannedShipment());
  for (const item of ITEMS) {
    w.items.items.set(item.orderItemId, item);
  }
  const layouts = new KeptLayouts();
  const lists = new RecordedLists();
  const bucket = new MemoryBucket();
  const analyser = new PackingListAnalyser(
    new SniffedPackingListDocumentReader(
      new CsvPackingListDocumentReader(),
      new XlsxPackingListDocumentReader(),
    ),
    new ItemsOfSupplier(w.items.items, w.shipments),
    layouts,
    new SilentClassifications(),
    new SilentSnapshots(),
  );
  const handler = new ImportPackingListHandler(
    analyser,
    w.suppliers,
    w.shipments,
    w.items,
    lists,
    layouts,
    bucket,
    w.journal,
    w.uow,
    w.ids,
    w.clock,
    w.intents,
  );
  return { ...w, layouts, lists, bucket, analyser, handler };
}

export function submission(
  csv: string,
  overrides: Partial<PackingListSubmission> = {},
): PackingListSubmission {
  return {
    shipmentId: "sh-1",
    supplierId: "sup-1",
    fileName: "ningbo.csv",
    bytes: Buffer.from(csv),
    sheet: null,
    headerLine: null,
    columns: COLUMNS,
    corrections: [],
    seenRemovals: null,
    ...overrides,
  };
}
