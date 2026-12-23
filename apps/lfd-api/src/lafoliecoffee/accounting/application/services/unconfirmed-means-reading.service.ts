import type { PayerMeansToConfirm } from "@lfd/backoffice-contracts";
import { Injectable } from "@nestjs/common";

import { Clock } from "../../../../platform/time/clock.js";
import { CollectionMandatesReader } from "../../domain/ports/collection-mandates.reader.js";
import { PayerStandingsReader } from "../../domain/ports/payer-standings.reader.js";
import { PayersCollectionMeansReader } from "../../domain/ports/payers-collection-means.reader.js";
import { isMeansUnconfirmed, settlesInOwnName } from "../../domain/services/unconfirmed-means.js";

/**
 * **« Moyen à confirmer »** : les comptes actifs, au compte, facturés en leur
 * nom, dont personne n'a dit comment ils règlent chez une entité au moins. La
 * règle est celle de la fiche (`isMeansUnconfirmed`), pour que les listes et la
 * fiche ne se contredisent pas.
 */
@Injectable()
export class UnconfirmedMeansReading {
  constructor(
    private readonly standings: PayerStandingsReader,
    private readonly means: PayersCollectionMeansReader,
    private readonly mandates: CollectionMandatesReader,
    private readonly clock: Clock,
  ) {}

  /** Une fois chacun, par ordre alphabétique. */
  async among(legalEntityIds: readonly string[]): Promise<readonly PayerMeansToConfirm[]> {
    const now = this.clock.now();
    const payers = (await this.standings.allAt(now)).filter((standing) =>
      settlesInOwnName(standing, now),
    );
    const ids = payers.map((payer) => payer.companyId);
    const [mandates, ...entriesByEntity] = await Promise.all([
      this.mandates.activeFor(ids),
      ...legalEntityIds.map((entityId) => this.means.entriesOfPayers(entityId, ids)),
    ]);
    return payers
      .filter((payer) =>
        legalEntityIds.some((entityId, index) =>
          isMeansUnconfirmed(entityId, {
            entries: entriesByEntity[index]?.get(payer.companyId) ?? [],
            mandates: mandates.filter((mandate) => mandate.companyId === payer.companyId),
          }),
        ),
      )
      .map((payer) => ({ companyId: payer.companyId, name: payer.name }))
      .sort((a, b) => a.name.localeCompare(b.name, "fr"));
  }
}
