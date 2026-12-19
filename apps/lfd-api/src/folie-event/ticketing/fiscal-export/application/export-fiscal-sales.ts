import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { CompanyWalls } from "../../../programme/channels/index.js";
import { fiscalExportCsv } from "../domain/fiscal-export-csv.js";
import { FiscalExportEntityNotFoundError } from "../domain/fiscal-export-errors.js";
import { FiscalPeriod } from "../domain/fiscal-period.js";
import { FiscalSalesReader } from "../domain/ports/fiscal-sales.reader.js";

export class ExportFiscalSalesQuery {
  constructor(
    readonly legalEntityId: string,
    /** `AAAA-MM-JJ`, à Paris, compris. */
    readonly from: string,
    readonly to: string,
    readonly staffUserId: string,
  ) {}
}

/** Le fichier rendu, recalculé à chaque lecture : rien ne s'écrit. */
export interface FiscalExportFile {
  readonly fileName: string;
  readonly csv: string;
}

/**
 * **L'export fiscal de la billetterie** (`plan-e5.md`, § 6.5 et q12) : une
 * ligne par vente d'origine d'une société, sur des jours de Paris. Une
 * lecture, pas une pièce : contrairement au journal VE3 du commerce, il ne se
 * garde pas et se relit à l'identique tant que rien ne bouge.
 */
@QueryHandler(ExportFiscalSalesQuery)
export class ExportFiscalSalesHandler implements IQueryHandler<
  ExportFiscalSalesQuery,
  FiscalExportFile
> {
  constructor(
    private readonly walls: CompanyWalls,
    private readonly reader: FiscalSalesReader,
  ) {}

  /**
   * @throws {FiscalExportEntityNotFoundError} la société est inconnue ou hors du mur.
   * @throws {FiscalPeriodReversedError} la fin précède le début.
   * @throws {FiscalPeriodTooLongError} plus d'une année.
   */
  async execute(query: ExportFiscalSalesQuery): Promise<FiscalExportFile> {
    const wall = await this.walls.of(query.staffUserId);
    if (!wall.includes(query.legalEntityId)) {
      throw new FiscalExportEntityNotFoundError();
    }
    const period = FiscalPeriod.of(query.from, query.to);
    const sales = await this.reader.of(query.legalEntityId, period);
    return {
      fileName: `folie-event-ventes-${period.from}-${period.to}.csv`,
      csv: fiscalExportCsv(sales),
    };
  }
}
