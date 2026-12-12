import { FixedClock } from "../../../../../platform/time/fixed-clock.js";
import { AutoInvoicingStateReader } from "../../../domain/ports/auto-invoicing-state.reader.js";
import {
  type InvoiceNoticeHold,
  InvoiceNoticeHoldReader,
  type InvoiceNoticeSendRequest,
  type SingleInvoiceNoticeSendRequest,
} from "../../../domain/ports/invoice-notice-holds.js";
import { InvoiceNoticeHolding } from "../invoice-notice-holding.js";

/** Une retenue telle que la table la garde. */
export interface StoredHold extends InvoiceNoticeHold {
  sendRequestedAt: Date | null;
  sendRequestedBy: string | null;
  sentAt: Date | null;
}

/**
 * La table `invoice_notice_hold` en mémoire, pour les cinq ports : elle
 * tient les mêmes conditions que l'adaptateur (`sent_at IS NULL`).
 */
export class MemoryInvoiceNoticeHolds extends InvoiceNoticeHoldReader {
  readonly rows = new Map<string, StoredHold>();

  hold(hold: InvoiceNoticeHold): Promise<void> {
    if (!this.rows.has(hold.invoiceId)) {
      this.rows.set(hold.invoiceId, {
        ...hold,
        sendRequestedAt: null,
        sendRequestedBy: null,
        sentAt: null,
      });
    }
    return Promise.resolve();
  }

  requestSend(request: InvoiceNoticeSendRequest): Promise<readonly string[]> {
    const touched: string[] = [];
    for (const row of this.rows.values()) {
      if (
        row.legalEntityId === request.legalEntityId &&
        row.periodClosesAt?.getTime() === request.periodClosesAt.getTime() &&
        row.sentAt === null
      ) {
        row.sendRequestedAt = request.at;
        row.sendRequestedBy = request.staffUserId;
        touched.push(row.invoiceId);
      }
    }
    return Promise.resolve(touched.sort());
  }

  requestSendOf(request: SingleInvoiceNoticeSendRequest): Promise<boolean> {
    const row = this.rows.get(request.invoiceId);
    if (row === undefined || row.sentAt !== null) {
      return Promise.resolve(false);
    }
    row.sendRequestedAt = request.at;
    row.sendRequestedBy = request.staffUserId;
    return Promise.resolve(true);
  }

  markSent(invoiceId: string, at: Date): Promise<void> {
    const row = this.rows.get(invoiceId);
    if (row !== undefined && row.sentAt === null) {
      row.sentAt = at;
    }
    return Promise.resolve();
  }

  isUnsent(invoiceId: string): Promise<boolean> {
    const row = this.rows.get(invoiceId);
    return Promise.resolve(row !== undefined && row.sentAt === null);
  }
}

/** Le réglage de l'émission automatique, le même pour toute entité, posé par le test. */
export class FixedAutoInvoicingState extends AutoInvoicingStateReader {
  constructor(private readonly on: boolean) {
    super();
  }

  enabledFor(): Promise<boolean> {
    return Promise.resolve(this.on);
  }
}

/** La retenue câblée sur une table en mémoire ; émission automatique allumée par défaut. */
export function noticeHolding(
  holds: MemoryInvoiceNoticeHolds = new MemoryInvoiceNoticeHolds(),
  autopilot = true,
  clock = new FixedClock(new Date(0)),
): InvoiceNoticeHolding {
  return new InvoiceNoticeHolding(new FixedAutoInvoicingState(autopilot), holds, clock);
}
