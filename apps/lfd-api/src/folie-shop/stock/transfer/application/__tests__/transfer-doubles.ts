import { InMemoryGestureIntentLedger } from "../../../../../platform/intent/__tests__/in-memory-gesture-intent.ledger.js";
import { OncePerIntent } from "../../../../../platform/intent/once-per-intent.js";
import { RecordingJournal } from "../../../../../platform/journal/__tests__/recording-journal.js";
import { VariantByBarcodeReader } from "../../../../catalogue/channels/index.js";
import type { StockPlace, StockPostingLine } from "../../../ledger/domain/stock-posting-line.js";
import { reservationWorld } from "../../../reservation/application/__tests__/reservation-doubles.js";
import { ConsumeStockReservationsHandler } from "../../../reservation/application/consume-stock-reservations.js";
import { PlaceStockReservationsHandler } from "../../../reservation/application/place-stock-reservations.js";
import { ReleaseStockReservationsHandler } from "../../../reservation/application/release-stock-reservations.js";
import { InMemoryBinStock } from "../../../availability/application/__tests__/availability-doubles.js";
import { places } from "../../domain/entities/__tests__/transfer-fixtures.js";
import type {
  ScanPhase,
  TransferPick,
  TransferSnapshot,
  TransferStatus,
} from "../../domain/entities/transfer-state.js";
import { Transfer } from "../../domain/entities/transfer.js";
import { PendingPicksReader } from "../../domain/ports/pending-picks.reader.js";
import {
  TransferReader,
  type TransferDetail,
  type TransferEnd,
  type TransferRecord,
} from "../../domain/ports/transfer.reader.js";
import { TransferNumbering } from "../../domain/ports/transfer-numbering.js";
import { TransferReservations } from "../../domain/ports/transfer-reservations.js";
import { TransferScanLog } from "../../domain/ports/transfer-scan-log.js";
import { TransferRepository } from "../../domain/ports/transfer.repository.js";
import { TransitPlace } from "../../domain/ports/transit-place.js";
import { InMemoryVirtualKits } from "../../../channels/__tests__/in-memory-virtual-kits.js";

/** Les transferts et leurs lectures en mémoire : un agrégat neuf à chaque chargement. */
export class InMemoryTransfers extends TransferRepository {
  readonly rows = new Map<string, TransferSnapshot>();
  readonly scans = new Set<string>();
  saves = 0;

  load(id: string): Promise<Transfer | null> {
    const row = this.rows.get(id);
    return Promise.resolve(row === undefined ? null : Transfer.rehydrate(row));
  }

  save(transfer: Transfer): Promise<void> {
    this.saves += 1;
    this.rows.set(transfer.id, transfer.toPersistence());
    transfer.newScans.forEach(({ phase, scanId }) =>
      this.scans.add(`${transfer.id}|${phase}|${scanId}`),
    );
    return Promise.resolve();
  }
}

/** Les lectures connues, calculées sur le dépôt doublé. */
export class InMemoryTransferScanLog extends TransferScanLog {
  constructor(private readonly transfers: InMemoryTransfers) {
    super();
  }

  known(
    transferId: string,
    phase: ScanPhase,
    scanIds: readonly string[],
  ): Promise<ReadonlySet<string>> {
    return Promise.resolve(
      new Set(scanIds.filter((id) => this.transfers.scans.has(`${transferId}|${phase}|${id}`))),
    );
  }
}

/**
 * La lecture des transferts calculée sur le dépôt doublé : les bouts du trajet
 * se nomment d'après les emplacements doublés, comme la jointure de la base.
 */
export class InMemoryTransferReader extends TransferReader {
  constructor(
    private readonly transfers: InMemoryTransfers,
    private readonly ends: ReadonlyMap<string, TransferEnd>,
  ) {
    super();
  }

  list(statuses: readonly TransferStatus[]): Promise<readonly TransferRecord[]> {
    return Promise.resolve(
      [...this.transfers.rows.values()]
        .filter((row) => statuses.includes(row.status))
        .map((row) => ({
          id: row.id,
          reference: row.reference,
          origin: this.end(row.originId),
          destination: this.end(row.destinationId),
          status: row.status,
          expectedArrivalOn: row.expectedArrivalOn,
          pieces: row.lines.reduce((sum, line) => sum + line.quantity, 0),
          draftedAt: row.draftedAt,
          shippedAt: row.shippedAt,
          receivedAt: row.receivedAt,
        })),
    );
  }

  one(id: string): Promise<TransferDetail | null> {
    const state = this.transfers.rows.get(id);
    return Promise.resolve(
      state === undefined
        ? null
        : { state, origin: this.end(state.originId), destination: this.end(state.destinationId) },
    );
  }

  private end(id: string): TransferEnd {
    return this.ends.get(id) ?? { id, name: id, kind: "warehouse" };
  }
}

/** Ce que d'autres transferts ont pris, rendu comme la requête : sans celui qui demande. */
export class InMemoryPendingPicks extends PendingPicksReader {
  readonly picks: { transferId: string; locationId: string; pick: TransferPick }[] = [];

  pendingAt(locationId: string, exceptTransferId: string): Promise<readonly TransferPick[]> {
    return Promise.resolve(
      this.picks
        .filter((held) => held.locationId === locationId && held.transferId !== exceptTransferId)
        .map(({ pick }) => pick),
    );
  }
}

class CountingNumbering extends TransferNumbering {
  private last = 0;

  next(): Promise<number> {
    this.last += 1;
    return Promise.resolve(this.last);
  }
}

export class SettableTransit extends TransitPlace {
  place: StockPlace | null = { locationId: "t", binId: "t-1" };

  find(): Promise<StockPlace | null> {
    return Promise.resolve(this.place);
  }
}

class KnownSkus extends VariantByBarcodeReader {
  skusByCode(codes: readonly string[]): Promise<ReadonlyMap<string, string>> {
    const known = ["TEE", "CAP", "MUG"];
    return Promise.resolve(
      new Map(codes.filter((code) => known.includes(code)).map((code) => [code, code])),
    );
  }
}

/** Les réservations par leurs VRAIS gestes, sur les doubles du sous-contexte. */
class HandledReservations extends TransferReservations {
  constructor(private readonly world: ReturnType<typeof reservationWorld>) {
    super();
  }

  hold(
    transferId: string,
    originId: string,
    lines: readonly { readonly sku: string; readonly quantity: number }[],
  ): Promise<void> {
    const { reservations, locations, uow, ids, clock } = this.world;
    return new PlaceStockReservationsHandler(
      reservations,
      locations,
      uow,
      ids,
      clock,
      new InMemoryVirtualKits(),
    ).execute({
      holder: { type: "transfer", id: transferId },
      lines: lines.map(({ sku, quantity }) => ({ locationId: originId, itemRef: sku, quantity })),
      expiresAt: null,
      audience: "internal",
    });
  }

  release(transferId: string): Promise<void> {
    const { reservations, uow, clock } = this.world;
    return new ReleaseStockReservationsHandler(reservations, uow, clock).execute({
      holder: { type: "transfer", id: transferId },
    });
  }

  consume(transferId: string, lines: readonly StockPostingLine[]): Promise<void> {
    const { reservations, locations, values, postings, uow, clock } = this.world;
    return new ConsumeStockReservationsHandler(
      reservations,
      locations,
      values,
      postings,
      uow,
      clock,
    ).execute({
      holder: { type: "transfer", id: transferId },
      source: { type: "transfer", id: transferId },
      lines,
    });
  }
}

export function transferWorld() {
  const stock = reservationWorld();
  const { warehouse, online, shop, transit } = places();
  for (const location of [warehouse, online, shop, transit]) {
    stock.locations.seed(location);
  }
  const transfers = new InMemoryTransfers();
  const ends = new Map(
    [warehouse, online, shop, transit].map(({ id, name, kind }) => [id, { id, name, kind }]),
  );
  return {
    ...stock,
    reader: new InMemoryTransferReader(transfers, ends),
    binStock: new InMemoryBinStock(),
    pendingPicks: new InMemoryPendingPicks(),
    held: stock.reservations,
    transfers,
    scanLog: new InMemoryTransferScanLog(transfers),
    numbering: new CountingNumbering(),
    transit: new SettableTransit(),
    barcodes: new KnownSkus(),
    reservations: new HandledReservations(stock),
    journal: new RecordingJournal(),
    intents: new OncePerIntent(new InMemoryGestureIntentLedger(), stock.clock),
  };
}
