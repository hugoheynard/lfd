import type {
  FolieEventLedgerEntityView,
  FolieEventLedgerExportFileView,
  FolieEventLedgerPendingPieceView,
} from "./ledger.views.js";
import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { EntityNames } from "../../../../legal-entities/channels/readings/entity-names.js";
import { CompanyWalls } from "../../../programme/channels/index.js";
import type { JournalPiece } from "../domain/journal-piece.js";
import {
  JournalExportsReader,
  type JournalExportRecord,
} from "../domain/ports/journal-exports.ports.js";
import { JournalBacklog } from "./journal-backlog.js";

export class ListJournalExportsQuery {
  constructor(readonly staffUserId: string) {}
}

/**
 * **Le journal, société par société** — celles que la personne gère et qui
 * ont émis une pièce de billets ou un fichier : les pièces prêtes avec le
 * compte qu'elles prendraient, les retenues et pourquoi, les fichiers gardés.
 */
@QueryHandler(ListJournalExportsQuery)
export class ListJournalExportsHandler implements IQueryHandler<
  ListJournalExportsQuery,
  readonly FolieEventLedgerEntityView[]
> {
  constructor(
    private readonly walls: CompanyWalls,
    private readonly names: EntityNames,
    private readonly backlog: JournalBacklog,
    private readonly exports: JournalExportsReader,
  ) {}

  async execute(query: ListJournalExportsQuery): Promise<readonly FolieEventLedgerEntityView[]> {
    const wall = await this.walls.of(query.staffUserId);
    const [issued, files] = await Promise.all([
      this.backlog.issuedIds(),
      this.exports.list(wall.legalEntityIds),
    ]);
    const entityIds = wall.legalEntityIds.filter(
      (id) => issued.has(id) || files.some((file) => file.legalEntityId === id),
    );
    const names = await this.names.namesOf(entityIds);
    return Promise.all(
      entityIds.map(async (id) => {
        const name = names.get(id) ?? id;
        const triage = await this.backlog.triage({ id, name }, issued.get(id) ?? []);
        return {
          legalEntityId: id,
          name,
          ready: triage.ready.map(({ piece, account }) => ({ ...pendingView(piece), account })),
          blocked: triage.blocked.map(({ piece, reasons }) => ({ ...pendingView(piece), reasons })),
          exports: files.filter((file) => file.legalEntityId === id).map(fileView),
        };
      }),
    );
  }
}

function pendingView(piece: JournalPiece): FolieEventLedgerPendingPieceView {
  return {
    invoiceId: piece.invoiceId,
    number: piece.number,
    kind: piece.kind,
    issuedOn: piece.issuedOn,
    buyerName: piece.buyerName,
    totalTtcCents: piece.totalTtcCents,
  };
}

function fileView(file: JournalExportRecord): FolieEventLedgerExportFileView {
  return {
    id: file.id,
    reference: file.reference,
    fileName: file.fileName,
    createdAt: file.createdAt.toISOString(),
    pieceCount: file.pieceCount,
    netTtcCents: file.netTtcCents,
    firstNumber: file.firstNumber,
    lastNumber: file.lastNumber,
  };
}
