import type { InitialCollectionMeansView } from "@lfd/backoffice-contracts";
import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { Clock } from "../../../../platform/time/clock.js";
import { BillingPayerNotFoundError } from "../../domain/errors/billing-mode-errors.js";
import { CollectionMandatesReader } from "../../domain/ports/collection-mandates.reader.js";
import { InvoiceIssuersReader } from "../../domain/ports/invoice-issuers.reader.js";
import { PayerCollectionMeansReader } from "../../domain/ports/payer-collection-means.reader.js";
import { PayerOrderHistoryReader } from "../../domain/ports/payer-order-history.reader.js";
import { PayerStandingReader } from "../../domain/ports/payer-standing.reader.js";
import {
  allowedMeansFor,
  collectionMeansPayerOf,
} from "../../domain/services/collection-means-payer.js";
import { latestMeansEntryOf } from "../../domain/services/collection-means-timeline.js";
import { isMeansUnconfirmed, settlesInOwnName } from "../../domain/services/unconfirmed-means.js";
import {
  DEFAULT_COLLECTION_MEANS,
  type CollectionMeans,
} from "../../domain/value-objects/collection-means.js";
import { GetInitialCollectionMeansQuery } from "./get-initial-collection-means.query.js";

/**
 * Le premier choix du moyen, vu de la fiche d'un compte. Les règles sont celles
 * du geste (`PayerCollectionMeansHistory.chooseFirst`, sans le droit
 * comptable) : l'écran n'offre que ce que le serveur accepterait.
 *
 * @throws {BillingPayerNotFoundError} le compte n'existe pas.
 */
@QueryHandler(GetInitialCollectionMeansQuery)
export class GetInitialCollectionMeansHandler implements IQueryHandler<
  GetInitialCollectionMeansQuery,
  InitialCollectionMeansView
> {
  constructor(
    private readonly standings: PayerStandingReader,
    private readonly issuers: InvoiceIssuersReader,
    private readonly payerMeans: PayerCollectionMeansReader,
    private readonly orderHistory: PayerOrderHistoryReader,
    private readonly mandates: CollectionMandatesReader,
    private readonly clock: Clock,
  ) {}

  async execute({
    companyId,
  }: GetInitialCollectionMeansQuery): Promise<InitialCollectionMeansView> {
    const now = this.clock.now();
    const standing = await this.standings.standingOf(companyId, now);
    if (standing === null) {
      throw new BillingPayerNotFoundError(companyId);
    }
    const onAccount = standing.onAccount === true;
    if (collectionMeansPayerOf(standing, now).followed) {
      return { requiresChoice: false, onAccount, chosen: [], choices: [], toConfirm: false };
    }
    const [issuers, everOrdered, mandates] = await Promise.all([
      this.issuers.activeIssuers(),
      this.orderHistory.hasEverOrdered(companyId),
      this.mandates.activeFor([companyId]),
    ]);
    const held = await Promise.all(
      issuers.map(async ({ legalEntityId }) => ({
        legalEntityId,
        entries: await this.payerMeans.entriesOf(legalEntityId, companyId),
      })),
    );
    const chosen = held.flatMap(({ legalEntityId, entries }) => {
      const latest = latestMeansEntryOf(entries);
      return latest === null
        ? []
        : [
            {
              legalEntityId,
              means: latest.means,
              effectiveAt: latest.effectiveFrom > now ? latest.effectiveFrom.toISOString() : null,
            },
          ];
    });
    const free = !everOrdered && mandates.length === 0;
    return {
      requiresChoice: true,
      onAccount,
      chosen,
      choices: choicesOf(allowedMeansFor({ ...standing, onAccount: true }), free, [
        ...new Set(chosen.map((entry) => entry.means)),
      ]),
      toConfirm:
        settlesInOwnName(standing, now) &&
        held.some(({ legalEntityId, entries }) =>
          isMeansUnconfirmed(legalEntityId, { entries, mandates }),
        ),
    };
  }
}

/** Libre : tout ce que le client admet. Sinon, le moyen déjà choisi, ou confirmer le prélèvement. */
function choicesOf(
  allowed: readonly CollectionMeans[],
  free: boolean,
  chosen: readonly CollectionMeans[],
): readonly CollectionMeans[] {
  if (free) {
    return allowed;
  }
  const kept = chosen.length === 0 ? [DEFAULT_COLLECTION_MEANS] : chosen;
  return allowed.filter((means) => kept.length === 1 && kept.includes(means));
}
