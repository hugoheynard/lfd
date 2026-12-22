import type { PayerMeansToConfirm } from "@lfd/backoffice-contracts";
import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { Clock } from "../../../../platform/time/clock.js";
import { LegalEntityNotFoundError } from "../../domain/errors/accounting-errors.js";
import { CollectionMandatesReader } from "../../domain/ports/collection-mandates.reader.js";
import { LegalEntityReader } from "../../domain/ports/legal-entity.reader.js";
import { PayerStandingsReader } from "../../domain/ports/payer-standings.reader.js";
import { PayersCollectionMeansReader } from "../../domain/ports/payers-collection-means.reader.js";
import { isMeansUnconfirmed, settlesInOwnName } from "../../domain/services/unconfirmed-means.js";
import { ListPayersMeansToConfirmQuery } from "./list-payers-means-to-confirm.query.js";

/**
 * **« Moyen à confirmer »**, chez une entité : les comptes actifs, au compte,
 * facturés en leur nom, dont personne n'a dit comment ils règlent. La règle est
 * celle de la fiche (`isMeansUnconfirmed`), pour que la liste et la fiche ne se
 * contredisent pas.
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
    private readonly standings: PayerStandingsReader,
    private readonly means: PayersCollectionMeansReader,
    private readonly mandates: CollectionMandatesReader,
    private readonly clock: Clock,
  ) {}

  async execute({
    legalEntityId,
  }: ListPayersMeansToConfirmQuery): Promise<readonly PayerMeansToConfirm[]> {
    if ((await this.entities.byId(legalEntityId)) === null) {
      throw new LegalEntityNotFoundError(legalEntityId);
    }
    const now = this.clock.now();
    const payers = (await this.standings.allAt(now)).filter((standing) =>
      settlesInOwnName(standing, now),
    );
    const ids = payers.map((payer) => payer.companyId);
    const [entries, mandates] = await Promise.all([
      this.means.entriesOfPayers(legalEntityId, ids),
      this.mandates.activeFor(ids),
    ]);
    return payers
      .filter((payer) =>
        isMeansUnconfirmed(legalEntityId, {
          entries: entries.get(payer.companyId) ?? [],
          mandates: mandates.filter((mandate) => mandate.companyId === payer.companyId),
        }),
      )
      .map((payer) => ({ companyId: payer.companyId, name: payer.name }))
      .sort((a, b) => a.name.localeCompare(b.name, "fr"));
  }
}
