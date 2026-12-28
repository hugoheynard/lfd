import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { Clock } from "../../../../platform/time/clock.js";
import { EventLocks } from "../../../programme/channels/index.js";
import { BillingDetails, type BillingDetailsInput } from "../domain/billing-details.js";
import { SelectionReader } from "../domain/ports/selection.reader.js";
import { SelectionRepository } from "../domain/ports/selection.repository.js";
import { SelectionSecrets } from "../domain/ports/selection-secrets.js";
import { SelectionNotFoundError } from "../domain/selection-errors.js";
import { assertSecretOpens } from "./selection-support.js";

export class GiveBillingCommand {
  constructor(
    readonly selectionId: string,
    /** Le secret de la sélection ; `null` : l'en-tête manque. */
    readonly secret: string | null,
    readonly billing: BillingDetailsInput,
  ) {}
}

/**
 * **L'acheteur donne son adresse de facturation** (`plan-e5.md`, § 12.5),
 * sélection ouverte : chaque achat payant a sa facture, émise après
 * l'encaissement, et « payer » la refuse sans elle. Redonnée, elle remplace
 * la précédente tant que le paiement n'est pas engagé.
 *
 * Dans l'ordre unique des verrous (`plan-e5.md`, § 6.0) : l'événement en
 * partage, puis la sélection.
 *
 * @sans-journal Geste anonyme d'un acheteur, sans auteur à nommer : la trace
 * est la sélection elle-même, puis la facture qu'elle fera émettre.
 */
@CommandHandler(GiveBillingCommand)
export class GiveBillingHandler implements ICommandHandler<GiveBillingCommand, void> {
  constructor(
    private readonly reader: SelectionReader,
    private readonly secrets: SelectionSecrets,
    private readonly locks: EventLocks,
    private readonly selections: SelectionRepository,
    private readonly unitOfWork: UnitOfWork,
    private readonly clock: Clock,
  ) {}

  /**
   * @throws {SelectionNotFoundError} le secret n'ouvre pas la sélection.
   * @throws {InvalidBillingDetailsError} l'adresse ne se facture pas.
   * @throws {SelectionExpiredError} l'échéance est passée.
   * @throws {SelectionClosedError} le paiement est engagé ou terminé.
   */
  async execute({ selectionId, secret, billing }: GiveBillingCommand): Promise<void> {
    const seen = assertSecretOpens(this.secrets, await this.reader.byId(selectionId), secret);
    const details = BillingDetails.of(billing);
    const at = this.clock.now();
    await this.unitOfWork.run(async () => {
      // L'ordre des verrous seulement : une soirée annulée se refuse à « payer ».
      await this.locks.share(seen.eventId);
      const selection = await this.selections.loadForUpdate(selectionId);
      if (selection === null) {
        throw new SelectionNotFoundError();
      }
      selection.giveBilling(details, at);
      await this.selections.save(selection);
    });
  }
}
