import type { BatchCollectionReturnsView } from "@lfd/backoffice-contracts";
import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { CollectionReturnsReader } from "../../domain/ports/collection-returns.reader.js";
import { MandateRecheckReader } from "../../domain/ports/mandate-recheck.reader.js";
import { ReturnableLinesReader } from "../../domain/ports/returnable-lines.reader.js";
import { BANK_RETURN_REASONS } from "../../domain/value-objects/bank-return-reason.js";
import { returnViews } from "../collection-return-view-support.js";
import { GetBatchCollectionReturnsQuery } from "./collection-return-queries.js";
import { CollectionBatchNotFoundError } from "../../domain/errors/collection-errors.js";
import { CollectionBatchExistenceReader } from "../../domain/ports/collection-batch-existence.reader.js";

/**
 * **Les retours d'un lot** (R5a), le plus récent d'abord, et la liste fermée
 * des motifs pour en saisir un.
 *
 * @throws {CollectionBatchNotFoundError} aucun retour, et aucun lot à cet identifiant.
 */
@QueryHandler(GetBatchCollectionReturnsQuery)
export class GetBatchCollectionReturnsHandler implements IQueryHandler<
  GetBatchCollectionReturnsQuery,
  BatchCollectionReturnsView
> {
  constructor(
    private readonly returns: CollectionReturnsReader,
    private readonly lines: ReturnableLinesReader,
    private readonly mandates: MandateRecheckReader,
    private readonly batches: CollectionBatchExistenceReader,
  ) {}

  async execute(query: GetBatchCollectionReturnsQuery): Promise<BatchCollectionReturnsView> {
    const rows = await this.returns.ofBatch(query.batchId);
    if (rows.length === 0 && !(await this.batches.exists(query.batchId))) {
      throw new CollectionBatchNotFoundError(query.batchId);
    }
    return {
      returns: await returnViews({ lines: this.lines, mandates: this.mandates }, rows),
      reasons: BANK_RETURN_REASONS,
    };
  }
}
