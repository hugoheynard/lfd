import type { TicketTransferSnapshot } from "../ticket-transfer.js";

/** **Les cessions, en lecture**, sans verrou. */
export abstract class TicketTransferReader {
  abstract byId(transferId: string): Promise<TicketTransferSnapshot | null>;

  /** La dernière cession de chacun de ces billets, vivante ou tranchée, par billet. */
  abstract latestOf(
    ticketIds: readonly string[],
  ): Promise<ReadonlyMap<string, TicketTransferSnapshot>>;
}
