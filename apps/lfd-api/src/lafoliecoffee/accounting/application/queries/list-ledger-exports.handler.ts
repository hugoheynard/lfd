import type { LedgerExportEntityView, LedgerExportsView } from "@lfd/backoffice-contracts";
import { type IQueryHandler, QueryHandler } from "@nestjs/cqrs";

import { EntityNames } from "../../../../legal-entities/channels/readings/index.js";
import { StaffAuthorDirectory } from "../../../../staff/directory/domain/staff-author-directory.js";
import { LedgerExportsReader } from "../../domain/ports/ledger-exports.js";
import { LedgerPending, type EntityBacklog } from "../ledger-pending.service.js";
import { ListLedgerExportsQuery } from "./ledger-export-queries.js";

/**
 * L'écran de l'export comptable : toutes les sociétés qui ont émis, pour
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
    return {
      legalEntityId: id,
      name,
      readyCount: ready.length,
      blocked: blocked.map(({ piece, reason }) => ({
        number: piece.number,
        code: reason.code,
        message: reason.message,
      })),
      startChoices: backlog.started ? null : backlog.pieces.map((piece) => piece.number),
    };
  }
}
