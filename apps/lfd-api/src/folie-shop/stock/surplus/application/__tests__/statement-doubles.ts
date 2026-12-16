import { AmbientAfterCommit } from "../../../../../platform/database/after-commit.js";
import { BackgroundWork } from "../../../../../platform/events/background-work.js";
import { InMemoryGestureIntentLedger } from "../../../../../platform/intent/__tests__/in-memory-gesture-intent.ledger.js";
import { OncePerIntent } from "../../../../../platform/intent/once-per-intent.js";
import { RecordingJournal } from "../../../../../platform/journal/__tests__/recording-journal.js";
import {
  StaffNotifier,
  type StaffNotice,
} from "../../../../../staff/notifications/domain/ports/staff-notifier.js";
import { SellableVariantsReader, type Sellability } from "../../../../catalogue/channels/index.js";
import { ApprovalThreshold } from "../../../approval/domain/entities/approval-threshold.js";
import { ApprovalThresholdRepository } from "../../../approval/domain/ports/approval-threshold.repository.js";
import { StockDiscrepancy } from "../../../discrepancy/domain/entities/stock-discrepancy.js";
import { StockDiscrepancyRepository } from "../../../discrepancy/domain/ports/stock-discrepancy.repository.js";
import { StockValue } from "../../../ledger/domain/entities/stock-value.js";
import { OrderLineRerouting } from "../../../fulfillment/application/order-line-rerouting.js";
import { StockAnnouncer } from "../../../shared/application/stock-announcer.js";
import {
  RecordingOutbox,
  SettableSources,
} from "../../../fulfillment/application/__tests__/fulfillment-doubles.js";
import { NO_LOT } from "../../../ledger/domain/stock-item-ref.js";
import { StockLocation } from "../../../location/domain/entities/stock-location.js";
import { StockDocumentNumbering } from "../../../numbering/domain/ports/stock-document-numbering.js";
import {
  reservationWorld,
  type InMemoryStockReservations,
} from "../../../reservation/application/__tests__/reservation-doubles.js";
import {
  StockReservation,
  type StockReservationHolder,
} from "../../../reservation/domain/entities/stock-reservation.js";
import {
  ReservedStock,
  type LockedBalance,
  type StockReservationKey,
} from "../../../reservation/domain/ports/reserved-stock.js";
import { StockBell } from "../../../shared/application/stock-bell.js";
import { ShelfReader } from "../../../shelf/domain/ports/shelf-reader.js";
import { ShelfBook, type ShelfHolding } from "../../../shelf/domain/shelf-book.js";
import type { TransferSnapshot } from "../../../transfer/domain/entities/transfer-state.js";
import { Transfer } from "../../../transfer/domain/entities/transfer.js";
import { TransferRepository } from "../../../transfer/domain/ports/transfer.repository.js";
import { SurplusReservations } from "../surplus-reservations.js";

/** Les étagères, posées par le test ; l'identifiant d'une adresse commence par celui de son emplacement. */
export class SettableShelves extends ShelfReader {
  private readonly shelves: ShelfBook["shelves"][number][] = [];

  put(binId: string, sku: string, holdings: readonly ShelfHolding[], corrections = 0): void {
    const others = this.shelves.filter((shelf) => shelf.binId !== binId || shelf.sku !== sku);
    const founding = binId.endsWith("gen");
    const shelf = { binId, binCode: founding ? "GENERAL" : "A-1", founding, sku };
    this.shelves.splice(0, this.shelves.length, ...others, { ...shelf, holdings, corrections });
  }

  at(ownerId: string, skus?: readonly string[]): Promise<ShelfBook> {
    const book = new ShelfBook(
      this.shelves
        .filter((shelf) => shelf.binId.startsWith(`${ownerId}-`))
        .filter((shelf) => skus === undefined || skus.includes(shelf.sku)),
    );
    return Promise.resolve(book);
  }
}

/** Les promesses prises par ligne de solde, calculées sur le dépôt doublé. */
export class InMemoryReservedStock extends ReservedStock {
  constructor(private readonly reservations: InMemoryStockReservations) {
    super();
  }

  async lock(keys: readonly StockReservationKey[]): Promise<readonly LockedBalance[]> {
    const locked: LockedBalance[] = [];
    for (const { locationId, itemRef, lotRef } of keys) {
      const row = this.reservations.allocations.get(`${locationId}|${itemRef}|${lotRef}`);
      if (row !== undefined) {
        const key = { locationId, itemRef, lotRef };
        const { onHand, reserved } = row;
        locked.push({ ...key, onHand, reserved, reservations: await this.liveAt([key]) });
      }
    }
    return locked;
  }

  liveAt(keys: readonly StockReservationKey[]): Promise<readonly StockReservation[]> {
    const live = [...this.reservations.rows.values()]
      .map((row) => StockReservation.rehydrate(row))
      .filter((one) => one.state === "live")
      .filter((one) =>
        keys.some((key) => key.locationId === one.locationId && key.itemRef === one.itemRef),
      );
    return Promise.resolve(live);
  }
}

export class InMemoryPreparedTransfers extends TransferRepository {
  readonly rows = new Map<string, TransferSnapshot>();
  /** L'ordre dans lequel les transferts ont été verrouillés. */
  readonly loaded: string[] = [];

  load(id: string): Promise<Transfer | null> {
    this.loaded.push(id);
    const row = this.rows.get(id);
    return Promise.resolve(row === undefined ? null : Transfer.rehydrate(row));
  }

  save(transfer: Transfer): Promise<void> {
    this.rows.set(transfer.id, transfer.toPersistence());
    return Promise.resolve();
  }
}

export class SettableThreshold extends ApprovalThresholdRepository {
  private current = ApprovalThreshold.unset();

  set(amountCents: number): void {
    this.current.change(amountCents, "direction", new Date(0));
  }

  load(): Promise<ApprovalThreshold> {
    return Promise.resolve(this.current);
  }

  save(threshold: ApprovalThreshold): Promise<void> {
    this.current = threshold;
    return Promise.resolve();
  }
}

class InMemoryDiscrepancies extends StockDiscrepancyRepository {
  readonly rows = new Map<string, ReturnType<StockDiscrepancy["toPersistence"]>>();

  openAt(locationId: string, skus?: readonly string[]): Promise<readonly StockDiscrepancy[]> {
    const open = [...this.rows.values()].filter(
      (row) =>
        row.locationId === locationId &&
        row.closedAt === null &&
        (skus === undefined || skus.includes(row.sku)),
    );
    return Promise.resolve(open.map((row) => StockDiscrepancy.rehydrate(row)));
  }

  save(discrepancy: StockDiscrepancy): Promise<void> {
    this.rows.set(discrepancy.id, discrepancy.toPersistence());
    return Promise.resolve();
  }
}

export class CountingNumbering extends StockDocumentNumbering {
  private last = 0;

  next(): Promise<number> {
    this.last += 1;
    return Promise.resolve(this.last);
  }
}

class KnownVariants extends SellableVariantsReader {
  sellabilityOf(skus: readonly string[]): Promise<ReadonlyMap<string, Sellability>> {
    const known = skus.filter((sku) => ["TEE", "CAP", "MUG"].includes(sku));
    const sellable = { active: true, productPublished: true, sellable: true };
    return Promise.resolve(new Map(known.map((sku) => [sku, sellable])));
  }
}

class RecordingNotifier extends StaffNotifier {
  readonly notices: StaffNotice[] = [];

  notify(notices: readonly StaffNotice[]): Promise<void> {
    this.notices.push(...notices);
    return Promise.resolve();
  }
}

/** Un transfert préparé de l'entrepôt vers la boutique, sans passer par ses gestes. */
export function preparedTransfer(id: string, reference: string): Transfer {
  const origin = StockLocation.openWarehouse({ id: "w", name: "Entrepôt", binId: "w-gen" });
  const transfer = Transfer.draft({
    ...{ id, reference, origin, expectedArrivalOn: null, draftedAt: new Date(0) },
    destination: StockLocation.openShop({ id: "s", name: "Boutique", binId: "s-gen" }),
    lines: [{ sku: "TEE", quantity: 1 }],
  });
  transfer.prepare(new Date(0));
  return transfer;
}

/**
 * Le monde d'un constat : l'entrepôt `w` (adresses `w-gen`, `w-a1`) et son
 * en-ligne `o`, la boutique `s`, des étagères, des promesses, des transferts
 * préparés. Les réservations et le surplus y sont les vrais, sur des dépôts
 * en mémoire.
 */
export function statementWorld() {
  const stock = reservationWorld();
  const warehouse = StockLocation.openWarehouse({
    ...{ id: "w", name: "Entrepôt de Lyon", binId: "w-gen" },
  });
  warehouse.addBin("w-a1", "A-1");
  const shop = StockLocation.openShop({ id: "s", name: "Boutique", binId: "s-gen" });
  shop.addBin("s-a1", "A-1");
  stock.locations.seed(warehouse);
  stock.locations.seed(shop);
  const transfers = new InMemoryPreparedTransfers();
  const journal = new RecordingJournal();
  const reserved = new InMemoryReservedStock(stock.reservations);
  const notifier = new RecordingNotifier();
  const sources = new SettableSources();
  const outbox = new RecordingOutbox();
  const announcer = new StockAnnouncer(journal, outbox, stock.ids);
  const rerouting = new OrderLineRerouting(
    ...([sources, stock.reservations, announcer, stock.ids, stock.clock] as const),
  );
  let minute = 0;
  return {
    ...stock,
    ...{ sources, outbox, announcer },
    ...{ transfers, journal, reserved, notifier, shelves: new SettableShelves() },
    surplus: new SurplusReservations(
      ...([reserved, stock.reservations, transfers, journal, stock.clock, rerouting] as const),
    ),
    bell: new StockBell(notifier, new AmbientAfterCommit(), new BackgroundWork(), stock.clock),
    thresholds: new SettableThreshold(),
    discrepancies: new InMemoryDiscrepancies(),
    numbering: new CountingNumbering(),
    variants: new KnownVariants(),
    intents: new OncePerIntent(new InMemoryGestureIntentLedger(), stock.clock),
    /** Promet des pièces ; chaque promesse est plus récente que la précédente. */
    promise: (
      holder: StockReservationHolder,
      locationId: string,
      sku: string,
      quantity: number,
      expiresAt: Date | null = null,
    ): void => {
      minute += 1;
      stock.reservations.seed(
        StockReservation.place(
          {
            ...{ id: `r${String(minute)}`, holder, locationId, quantity, expiresAt },
            itemRef: sku,
            lotRef: NO_LOT,
          },
          new Date((minute - 1_000) * 60_000),
        ),
      );
    },
    value: (sku: string, quantity: number, valueMillicents: bigint): void => {
      const value = StockValue.empty(sku);
      value.receive(quantity, valueMillicents);
      stock.values.rows.set(sku, value.toPersistence());
    },
    prepare: (transfer: Transfer): void => {
      transfers.rows.set(transfer.id, transfer.toPersistence());
    },
  };
}
