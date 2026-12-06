import { POINTAGE_MAX_CLOSURES, type PointageClosuresView } from "@lfd/backoffice-contracts";
import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { PointageClosuresReading } from "../services/pointage-closures-reading.js";
import { ListPointageClosuresQuery } from "./list-pointage-closures.query.js";

/**
 * **La page « Clôtures » des rattrapages** (`le-pointage-et-les-rattrapages.md`) : les clôtures de l'entité dans la fenêtre, au plus
 * douze — et, pour chacune, les factures qui partiront ensemble : leurs bons,
 * ce qui reste à pointer, le verdict, les manques du payeur et la date limite
 * d'une facture retenue. Une seule passe de lectures (`PointageClosuresReading`).
 *
 * @throws {LegalEntityNotFoundError} l'entité n'existe pas.
 * @throws {PointageWindowInvalidError} un jour de la fenêtre ne se lit pas.
 */
@QueryHandler(ListPointageClosuresQuery)
export class ListPointageClosuresHandler implements IQueryHandler<
  ListPointageClosuresQuery,
  PointageClosuresView
> {
  constructor(private readonly reading: PointageClosuresReading) {}

  execute(query: ListPointageClosuresQuery): Promise<PointageClosuresView> {
    return this.reading.read(query.legalEntityId, query.from, query.to, POINTAGE_MAX_CLOSURES);
  }
}
