import type { PayerMeansToConfirm } from "@lfd/backoffice-contracts";
import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { LegalEntityNotFoundError } from "../../domain/errors/accounting-errors.js";
import { LegalEntityReader } from "../../domain/ports/legal-entity.reader.js";
import { UnconfirmedMeansReading } from "../services/unconfirmed-means-reading.service.js";
import { ListPayersMeansToConfirmQuery } from "./list-payers-means-to-confirm.query.js";

/**
 * Les clients dont le moyen reste à confirmer chez UNE entité.
 *
 * @throws {LegalEntityNotFoundError} l'entité n'existe pas.
 */
@QueryHandler(ListPayersMeansToConfirmQuery)
export class ListPayersMeansToConfirmHandler implements IQueryHandler<
  ListPayersMeansToConfirmQuery,
  readonly PayerMeansToConfirm[]
> {
  constructor(
    private readonly entities: LegalEntityReader,
    private readonly unconfirmed: UnconfirmedMeansReading,
  ) {}

  async execute({
    legalEntityId,
  }: ListPayersMeansToConfirmQuery): Promise<readonly PayerMeansToConfirm[]> {
    if ((await this.entities.byId(legalEntityId)) === null) {
      throw new LegalEntityNotFoundError(legalEntityId);
    }
    return this.unconfirmed.among([legalEntityId]);
  }
}
