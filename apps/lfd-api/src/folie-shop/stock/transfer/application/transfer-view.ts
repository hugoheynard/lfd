import type { StockLocationKind } from "../../location/domain/entities/stock-location.js";
import {
  countedOf,
  isLate,
  pickedOf,
  unexpectedSkus,
  type ScanPhase,
  type TransferLossReason,
  type TransferStatus,
} from "../domain/entities/transfer-state.js";
import type { TransferDetail, TransferRecord } from "../domain/ports/transfer.reader.js";

interface TransferEndView {
  readonly id: string;
  readonly name: string;
  readonly kind: StockLocationKind;
}

/** Un transfert dans la liste. `late` : expédié, et son jour prévu est passé. */
export interface TransferSummaryView extends TransferRecord {
  readonly late: boolean;
}

export interface TransferLineView {
  readonly sku: string;
  readonly quantity: number;
  readonly picked: number;
  readonly counted: number;
  /** Les trois : `null` tant que le transfert n'est pas réceptionné. */
  readonly received: number | null;
  readonly lost: number | null;
  readonly lossReason: TransferLossReason | null;
}

/** Le transfert tel que l'équipe le lit : des pièces, aucune valeur. */
export interface TransferView {
  readonly id: string;
  readonly reference: string;
  readonly origin: TransferEndView;
  readonly destination: TransferEndView;
  readonly status: TransferStatus;
  readonly expectedArrivalOn: string | null;
  readonly late: boolean;
  readonly receivingBinId: string | null;
  readonly draftedAt: Date;
  readonly preparedAt: Date | null;
  readonly shippedAt: Date | null;
  readonly receivedAt: Date | null;
  readonly cancelledAt: Date | null;
  readonly lines: readonly TransferLineView[];
  /** Ce qui est pris ou compté, et que le transfert ne demande pas. */
  readonly unexpected: readonly {
    readonly sku: string;
    readonly picked: number;
    readonly counted: number;
  }[];
  readonly setAside: readonly {
    readonly phase: ScanPhase;
    readonly scanId: string;
    readonly code: string;
    readonly binId: string | null;
  }[];
}

/** @param today le jour de Paris. */
export function transferView(
  { state, origin, destination }: TransferDetail,
  today: string,
): TransferView {
  return {
    id: state.id,
    reference: state.reference,
    origin,
    destination,
    status: state.status,
    expectedArrivalOn: state.expectedArrivalOn,
    late: isLate(state, today),
    receivingBinId: state.receivingBinId,
    draftedAt: state.draftedAt,
    preparedAt: state.preparedAt,
    shippedAt: state.shippedAt,
    receivedAt: state.receivedAt,
    cancelledAt: state.cancelledAt,
    lines: state.lines.map((line) => ({
      sku: line.sku,
      quantity: line.quantity,
      picked: pickedOf(state, line.sku),
      counted: countedOf(state, line.sku),
      received: line.received,
      lost: line.lost,
      lossReason: line.lossReason,
    })),
    unexpected: unexpectedSkus(state).map((sku) => ({
      sku,
      picked: pickedOf(state, sku),
      counted: countedOf(state, sku),
    })),
    setAside: state.setAside,
  };
}
