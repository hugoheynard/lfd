import { Injectable } from "@nestjs/common";

import type { FolieEventTicketTransfer as TransferRow } from "../../../../platform/database/client/client.js";
import { PrismaService } from "../../../../platform/database/prisma.service.js";
import { oneOf } from "../../tickets/infrastructure/ticket.mapper.js";
import { TicketTransferReader } from "../domain/ports/ticket-transfer.reader.js";
import { TicketTransferRepository } from "../domain/ports/ticket-transfer.repository.js";
import {
  TicketTransfer,
  type TicketTransferSnapshot,
  type TransferState,
} from "../domain/ticket-transfer.js";

const STATES: readonly TransferState[] = ["offered", "accepted", "withdrawn", "closed"];

function snapshotOf(row: TransferRow): TicketTransferSnapshot {
  const { recipientName, recipientEmail, state, language, ...others } = row;
  return {
    ...others,
    recipient:
      recipientName === null || recipientEmail === null
        ? null
        : { name: recipientName, email: recipientEmail },
    language: language === "en" ? "en" : "fr",
    state: oneOf(STATES, state, "folie_event.ticket_transfer.state"),
  };
}

function rowOf({ recipient, ...others }: TicketTransferSnapshot) {
  return {
    ...others,
    recipientName: recipient?.name ?? null,
    recipientEmail: recipient?.email ?? null,
  };
}

@Injectable()
export class PrismaTicketTransferRepository extends TicketTransferRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  /** `ON CONFLICT DO NOTHING` : l'unicité partielle refuse sans lever. */
  async add(transfer: TicketTransfer): Promise<boolean> {
    const { count } = await this.prisma.folieEventTicketTransfer.createMany({
      data: [rowOf(transfer.snapshot())],
      skipDuplicates: true,
    });
    return count === 1;
  }

  async loadForUpdate(transferId: string): Promise<TicketTransfer | null> {
    const [locked] = await this.prisma.$queryRaw<readonly { id: string }[]>`
      SELECT "id" FROM "folie_event"."ticket_transfer" WHERE "id" = ${transferId} FOR UPDATE`;
    return locked === undefined ? null : this.load(locked.id);
  }

  async offeredForUpdate(ticketId: string): Promise<TicketTransfer | null> {
    const [locked] = await this.prisma.$queryRaw<readonly { id: string }[]>`
      SELECT "id" FROM "folie_event"."ticket_transfer"
       WHERE "ticket_id" = ${ticketId} AND "state" = 'offered' FOR UPDATE`;
    return locked === undefined ? null : this.load(locked.id);
  }

  countOf(ticketId: string): Promise<number> {
    return this.prisma.folieEventTicketTransfer.count({ where: { ticketId } });
  }

  async save(transfer: TicketTransfer): Promise<void> {
    const { id, state, settledAt, termsVersionId, termsAcceptedAt } = transfer.snapshot();
    await this.prisma.folieEventTicketTransfer.update({
      where: { id },
      data: { state, settledAt, termsVersionId, termsAcceptedAt },
    });
  }

  async forgetRecipients(startedBefore: Date, at: Date): Promise<number> {
    const forgotten = await this.prisma.$executeRaw`
      UPDATE "folie_event"."ticket_transfer" t
         SET "recipient_name" = NULL, "recipient_email" = NULL,
             "state" = CASE t."state" WHEN 'offered' THEN 'closed' ELSE t."state" END,
             "settled_at" = coalesce(t."settled_at", ${at})
        FROM "folie_event"."ticket" k
       WHERE k."id" = t."ticket_id" AND k."print_starts_at" < ${startedBefore}
         AND t."state" <> 'accepted' AND t."recipient_email" IS NOT NULL`;
    return forgotten;
  }

  private async load(id: string): Promise<TicketTransfer | null> {
    const row = await this.prisma.folieEventTicketTransfer.findUnique({ where: { id } });
    return row === null ? null : TicketTransfer.restore(snapshotOf(row));
  }
}

@Injectable()
export class PrismaTicketTransferReader extends TicketTransferReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async byId(transferId: string): Promise<TicketTransferSnapshot | null> {
    const row = await this.prisma.folieEventTicketTransfer.findUnique({
      where: { id: transferId },
    });
    return row === null ? null : snapshotOf(row);
  }

  async latestOf(
    ticketIds: readonly string[],
  ): Promise<ReadonlyMap<string, TicketTransferSnapshot>> {
    const rows = await this.prisma.folieEventTicketTransfer.findMany({
      where: { ticketId: { in: [...ticketIds] } },
      // La plus récente en dernier : c'est elle que la table garde.
      orderBy: [{ offeredAt: "asc" }, { id: "asc" }],
    });
    return new Map(rows.map((row) => [row.ticketId, snapshotOf(row)]));
  }
}
