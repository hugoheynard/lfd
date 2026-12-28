import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { CompanyWalls } from "../../../programme/channels/index.js";
import { LedgerExportNotFoundError } from "../domain/ledger-errors.js";
import { JournalExportsReader } from "../domain/ports/journal-exports.ports.js";

export class GetJournalExportFileQuery {
  constructor(
    readonly exportId: string,
    readonly staffUserId: string,
  ) {}
}

/** Le fichier rendu. */
export interface JournalFile {
  readonly fileName: string;
  readonly csv: string;
}

/**
 * **Un fichier gardé**, à l'identique à chaque téléchargement.
 *
 * @throws {LedgerExportNotFoundError} inconnu, ou d'une société hors du mur.
 */
@QueryHandler(GetJournalExportFileQuery)
export class GetJournalExportFileHandler implements IQueryHandler<
  GetJournalExportFileQuery,
  JournalFile
> {
  constructor(
    private readonly walls: CompanyWalls,
    private readonly exports: JournalExportsReader,
  ) {}

  async execute(query: GetJournalExportFileQuery): Promise<JournalFile> {
    const [file, wall] = await Promise.all([
      this.exports.fileOf(query.exportId),
      this.walls.of(query.staffUserId),
    ]);
    if (file === null || !wall.includes(file.legalEntityId)) {
      throw new LedgerExportNotFoundError();
    }
    return { fileName: file.fileName, csv: file.csv };
  }
}
