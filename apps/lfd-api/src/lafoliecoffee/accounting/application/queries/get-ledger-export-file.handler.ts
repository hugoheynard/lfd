import { type IQueryHandler, QueryHandler } from "@nestjs/cqrs";

import { LedgerExportNotFoundError } from "../../domain/errors/ledger-export-errors.js";
import { LedgerExportsReader } from "../../domain/ports/ledger-exports.js";
import { GetLedgerExportFileQuery } from "./ledger-export-queries.js";

/** Le fichier et le nom qu'on propose au navigateur. */
export interface LedgerFile {
  readonly csv: string;
  readonly fileName: string;
}

/**
 * Le fichier gardé, à l'octet près : il n'est jamais recalculé.
 *
 * @throws {LedgerExportNotFoundError}
 */
@QueryHandler(GetLedgerExportFileQuery)
export class GetLedgerExportFileHandler implements IQueryHandler<
  GetLedgerExportFileQuery,
  LedgerFile
> {
  constructor(private readonly exports: LedgerExportsReader) {}

  async execute(query: GetLedgerExportFileQuery): Promise<LedgerFile> {
    const file = await this.exports.fileOf(query.exportId);
    if (file === null) {
      throw new LedgerExportNotFoundError(query.exportId);
    }
    return file;
  }
}
