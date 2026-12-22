import type { PayerMeansToConfirm } from "@lfd/backoffice-contracts";
import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { LegalEntityReader } from "../../domain/ports/legal-entity.reader.js";
import { UnconfirmedMeansReading } from "../services/unconfirmed-means-reading.service.js";
import { ListCompaniesMeansToConfirmQuery } from "./list-companies-means-to-confirm.query.js";

/** Le filtre « Moyen à confirmer » de Comptes clients. Une entité archivée n'émet plus : elle ne compte pas. */
@QueryHandler(ListCompaniesMeansToConfirmQuery)
export class ListCompaniesMeansToConfirmHandler implements IQueryHandler<
  ListCompaniesMeansToConfirmQuery,
  readonly PayerMeansToConfirm[]
> {
  constructor(
    private readonly entities: LegalEntityReader,
    private readonly unconfirmed: UnconfirmedMeansReading,
  ) {}

  async execute(): Promise<readonly PayerMeansToConfirm[]> {
    const living = (await this.entities.list()).filter((entity) => entity.archivedAt === null);
    return this.unconfirmed.among(living.map((entity) => entity.id));
  }
}
