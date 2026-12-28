import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { Clock } from "../../../../platform/time/clock.js";
import { EventLocks } from "../../../programme/channels/index.js";
import { SalesTermsDesk, type SeenTerms } from "../../terms/application/sales-terms-desk.js";
import { SelectionReader } from "../domain/ports/selection.reader.js";
import { SelectionRepository } from "../domain/ports/selection.repository.js";
import { SelectionSecrets } from "../domain/ports/selection-secrets.js";
import { SelectionNotFoundError } from "../domain/selection-errors.js";
import { assertSecretOpens } from "./selection-support.js";

export class AcceptTermsCommand {
  constructor(
    readonly selectionId: string,
    /** Le secret de la sélection ; `null` : l'en-tête manque. */
    readonly secret: string | null,
    readonly seen: SeenTerms,
  ) {}
}

/**
 * **L'acheteur coche la case** : les CGV du vendeur et les conditions d'entrée de la soirée,
 * telles que l'écran les montrait. Gardé sur la sélection, et non dans la demande de payer :
 * l'écran de la carte rappelle « payer » à chaque rechargement, sans rien redemander.
 *
 * L'ordre des verrous : l'événement en partage, puis la sélection.
 *
 * @sans-journal Geste anonyme d'un acheteur : la trace est la sélection, puis la commande.
 */
@CommandHandler(AcceptTermsCommand)
export class AcceptTermsHandler implements ICommandHandler<AcceptTermsCommand, void> {
  constructor(
    private readonly reader: SelectionReader,
    private readonly secrets: SelectionSecrets,
    private readonly locks: EventLocks,
    private readonly selections: SelectionRepository,
    private readonly terms: SalesTermsDesk,
    private readonly unitOfWork: UnitOfWork,
    private readonly clock: Clock,
  ) {}

  /**
   * @throws {SelectionNotFoundError} le secret n'ouvre pas la sélection.
   * @throws {SalesTermsMissingError} la société n'a pas de CGV publiées.
   * @throws {TermsChangedError} ce que l'écran montrait n'est plus en vigueur.
   * @throws {SelectionExpiredError} l'échéance est passée.
   * @throws {SelectionClosedError} le paiement est engagé ou terminé.
   */
  async execute({ selectionId, secret, seen }: AcceptTermsCommand): Promise<void> {
    const found = assertSecretOpens(this.secrets, await this.reader.byId(selectionId), secret);
    const at = this.clock.now();
    await this.unitOfWork.run(async () => {
      await this.locks.share(found.eventId);
      const selection = await this.selections.loadForUpdate(selectionId);
      if (selection === null) {
        throw new SelectionNotFoundError();
      }
      selection.acceptTerms(
        await this.terms.accept(seen, found.legalEntityId, found.eventId, at),
        at,
      );
      await this.selections.save(selection);
    });
  }
}
