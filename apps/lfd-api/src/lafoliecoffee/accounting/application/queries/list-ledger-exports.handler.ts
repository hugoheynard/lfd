import type {
  BlockedLedgerPieceView,
  LedgerExportEntityView,
  LedgerExportsView,
  OutsideLedgerPieceView,
} from "@lfd/backoffice-contracts";
import { type IQueryHandler, QueryHandler } from "@nestjs/cqrs";

import type { LedgerPiece } from "../../../../invoicing/channels/readings/index.js";
import { EntityNames } from "../../../../legal-entities/channels/readings/index.js";
import type { AppError } from "../../../../platform/shared/errors/app-error.js";
import { StaffAuthorDirectory } from "../../../../staff/directory/domain/staff-author-directory.js";
import { LedgerExportsReader } from "../../domain/ports/ledger-exports.js";
import { LedgerPending, type EntityBacklog } from "../ledger-pending.service.js";
import { ListLedgerExportsQuery } from "./ledger-export-queries.js";

/**
 * L'écran de l'export comptable : toutes les sociétés qui ont émis
 * une pièce ou vendu à un particulier, pour
 * qu'aucune ne s'oublie, et les fichiers déjà générés.
 */
@QueryHandler(ListLedgerExportsQuery)
export class ListLedgerExportsHandler implements IQueryHandler<
  ListLedgerExportsQuery,
  LedgerExportsView
> {
  constructor(
    private readonly pending: LedgerPending,
    private readonly exports: LedgerExportsReader,
    private readonly entities: EntityNames,
    private readonly authors: StaffAuthorDirectory,
  ) {}

  async execute(): Promise<LedgerExportsView> {
    const [backlogs, records] = await Promise.all([this.pending.byEntity(), this.exports.all()]);
    const [names, authors] = await Promise.all([
      this.entities.namesOf([...backlogs.keys()]),
      this.authors.identify(records.map((record) => record.createdByStaffId)),
    ]);
    const nameOf = (id: string): string => names.get(id) ?? id;
    return {
      entities: await Promise.all(
        [...backlogs].map(([id, backlog]) => this.entityView(id, nameOf(id), backlog)),
      ),
      files: records.map((record) => ({
        id: record.id,
        reference: record.reference,
        fileName: record.fileName,
        entityName: nameOf(record.legalEntityId),
        createdAt: record.createdAt.toISOString(),
        byName: authors.nameOf(record.createdByStaffId),
        pieceCount: record.pieceCount,
        netTtcCents: record.netTtcCents,
        firstNumber: record.firstNumber,
        lastNumber: record.lastNumber,
      })),
    };
  }

  private async entityView(
    id: string,
    name: string,
    backlog: EntityBacklog,
  ): Promise<LedgerExportEntityView> {
    const { ready, blocked } = await this.pending.triage(backlog.pieces, { id, name });
    const retail = await this.pending.triageRetail(backlog.retail);
    return {
      legalEntityId: id,
      name,
      readyCount: ready.length + retail.ready.length,
      blocked: [
        ...blocked.map(({ piece, reason }) => blockedView(piece.number, reason)),
        ...retail.blocked.map(({ entry, reason }) => blockedView(entry.orderNumber, reason)),
      ],
      retailInvoicesSetAside: backlog.setAsideCount,
      outsideLedger: backlog.outside.map(outsideView),
      startChoices: backlog.started ? null : backlog.pieces.map((piece) => piece.number),
    };
  }
}

/** `381` : un avoir (UNTDID 1001). */
const CREDIT_NOTE = "381";

function outsideView(piece: LedgerPiece): OutsideLedgerPieceView {
  return {
    number: piece.number,
    kind: piece.type === CREDIT_NOTE ? "credit_note" : "invoice",
    issuedOn: piece.issuedOn,
    buyerName: piece.buyerName,
    totalHtCents: piece.totalHtCents,
    totalVatCents: piece.totalVatCents,
    totalTtcCents: piece.totalTtcCents,
  };
}

function blockedView(number: string, reason: AppError): BlockedLedgerPieceView {
  return { number, code: reason.code, message: reason.message };
}
