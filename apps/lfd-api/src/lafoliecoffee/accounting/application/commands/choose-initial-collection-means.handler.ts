import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { Clock } from "../../../../platform/time/clock.js";
import { CollectionMeansWithoutAccountTermsError } from "../../domain/errors/collection-means-errors.js";
import { PayerStandingReader } from "../../domain/ports/payer-standing.reader.js";
import { requireCollectionMeansPayer } from "../../domain/services/collection-means-payer.js";
import { collectionMeansOf } from "../../domain/value-objects/collection-means.js";
import { AccountPaymentOpener } from "../account-payment-opener.js";
import { ChooseInitialCollectionMeansCommand } from "./choose-initial-collection-means.command.js";

/**
 * Confirme le moyen d'un client **déjà** au compte : le même premier choix qu'en
 * accordant (`AccountPaymentOpener`), avec les mêmes refus. Un moyen déjà choisi,
 * redemandé, n'écrit rien.
 *
 * `@sans-journal` le fait `payer.collection_means_changed` est publié par
 * `AccountPaymentOpener`, dans la transaction.
 *
 * @throws {BillingPayerNotFoundError} le compte n'existe pas.
 * @throws {NotACollectionMeansPayerError} il est facturé chez un autre.
 * @throws {CollectionMeansWithoutAccountTermsError} il ne commande pas au compte.
 */
@CommandHandler(ChooseInitialCollectionMeansCommand)
export class ChooseInitialCollectionMeansHandler implements ICommandHandler<
  ChooseInitialCollectionMeansCommand,
  void
> {
  constructor(
    private readonly standings: PayerStandingReader,
    private readonly opener: AccountPaymentOpener,
    private readonly clock: Clock,
    private readonly uow: UnitOfWork,
  ) {}

  async execute(command: ChooseInitialCollectionMeansCommand): Promise<void> {
    const means = collectionMeansOf(command.means);
    const at = this.clock.now();
    const standing = await this.standings.standingOf(command.companyId, at);
    const payer = requireCollectionMeansPayer(command.companyId, standing, at);
    if (standing?.onAccount !== true) {
      throw new CollectionMeansWithoutAccountTermsError(payer.name);
    }
    await this.uow.run(() => this.opener.open(payer, means, at, command.staffId));
  }
}
