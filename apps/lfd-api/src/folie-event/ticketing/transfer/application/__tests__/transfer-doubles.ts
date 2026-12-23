import { TransferRules, type EventTransferRules } from "../../../../programme/channels/index.js";
import { TicketTransferReader } from "../../domain/ports/ticket-transfer.reader.js";
import { TicketTransferRepository } from "../../domain/ports/ticket-transfer.repository.js";
import { TicketTransfer, type TicketTransferSnapshot } from "../../domain/ticket-transfer.js";

/** Les cessions en mémoire : une seule offre vivante par billet, comme l'unicité partielle. */
export class Transfers extends TicketTransferRepository {
  readonly rows = new Map<string, TicketTransferSnapshot>();

  add(transfer: TicketTransfer): Promise<boolean> {
    const row = transfer.snapshot();
    const taken = [...this.rows.values()].some(
      ({ ticketId, state }) => ticketId === row.ticketId && state === "offered",
    );
    if (!taken) {
      this.rows.set(row.id, row);
    }
    return Promise.resolve(!taken);
  }
  loadForUpdate(transferId: string): Promise<TicketTransfer | null> {
    return Promise.resolve(restored(this.rows.get(transferId)));
  }
  offeredForUpdate(ticketId: string): Promise<TicketTransfer | null> {
    return Promise.resolve(
      restored(
        [...this.rows.values()].find((row) => row.ticketId === ticketId && row.state === "offered"),
      ),
    );
  }
  countOf(ticketId: string): Promise<number> {
    return Promise.resolve(
      [...this.rows.values()].filter((row) => row.ticketId === ticketId).length,
    );
  }
  save(transfer: TicketTransfer): Promise<void> {
    this.rows.set(transfer.id, transfer.snapshot());
    return Promise.resolve();
  }
  forgetRecipients(): Promise<number> {
    return Promise.reject(new Error("forgetRecipients n'est pas joué ici : le SQL a son e2e"));
  }
}

function restored(row: TicketTransferSnapshot | undefined): TicketTransfer | null {
  return row === undefined ? null : TicketTransfer.restore(row);
}

export class TransfersRead extends TicketTransferReader {
  constructor(private readonly transfers: Transfers) {
    super();
  }
  byId(transferId: string): Promise<TicketTransferSnapshot | null> {
    return Promise.resolve(this.transfers.rows.get(transferId) ?? null);
  }
  latestOf(ticketIds: readonly string[]): Promise<ReadonlyMap<string, TicketTransferSnapshot>> {
    return Promise.resolve(
      new Map(
        [...this.transfers.rows.values()]
          .filter(({ ticketId }) => ticketIds.includes(ticketId))
          .map((row) => [row.ticketId, row]),
      ),
    );
  }
}

/** Ce que l'équipe permet, réglable par test. */
export class Rules extends TransferRules {
  rules: EventTransferRules | null = { transferAllowed: true, transferInvitations: false };
  of(): Promise<EventTransferRules | null> {
    return Promise.resolve(this.rules);
  }
}
