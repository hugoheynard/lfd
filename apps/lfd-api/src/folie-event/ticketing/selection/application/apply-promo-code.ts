import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { IdGenerator } from "../../../../platform/id/id-generator.js";
import { Clock } from "../../../../platform/time/clock.js";
import { EventLocks } from "../../../programme/channels/index.js";
import { RegistrationClosedError } from "../../registration/domain/registration-errors.js";
import { promoCodeLookup } from "../../promo/domain/promo-code-text.js";
import { PromoCode } from "../../promo/domain/promo-code.js";
import { PromoCodeNotValidError } from "../../promo/domain/promo-errors.js";
import { PromoCodeReader } from "../../promo/domain/ports/promo-code.reader.js";
import { SelectionReader } from "../domain/ports/selection.reader.js";
import { SelectionRepository } from "../domain/ports/selection.repository.js";
import { SelectionSecrets } from "../domain/ports/selection-secrets.js";
import { SelectionNotFoundError } from "../domain/selection-errors.js";
import { assertSecretOpens } from "./selection-support.js";

export class ApplyPromoCodeCommand {
  constructor(
    readonly selectionId: string,
    /** Le secret de la sélection ; `null` : l'en-tête manque. */
    readonly secret: string | null,
    /** Les lettres telles que l'acheteur les a tapées : la casse ne compte pas. */
    readonly code: string,
  ) {}
}

/**
 * **Poser un code promo sur sa sélection** (`plan-e4.md`, § 5.6), sélection
 * ouverte. Le code arrive dans le corps, jamais dans l'adresse : le lien
 * `…?code=` est une commodité de l'écran. Posé, il ouvre ses tarifs cachés à
 * la sélection, et sa remise se déduit des places de ses tarifs, au paiement
 * comme à la lecture.
 *
 * L'utilisation se prend comme une place (`used < max_uses`, en base) dans
 * l'ordre unique des verrous (`plan-e5.md`, § 6.0) : l'événement en partage,
 * la sélection, puis le code — deux sélections qui se disputent la dernière
 * utilisation, une seule l'a. Un code inconnu, archivé ou hors de sa fenêtre
 * reçoit la même réponse.
 *
 * @sans-journal Geste anonyme d'un acheteur, sans auteur à nommer : la trace
 * est la ligne `promo_use` qui naît avec lui, et le compteur du code.
 */
@CommandHandler(ApplyPromoCodeCommand)
export class ApplyPromoCodeHandler implements ICommandHandler<ApplyPromoCodeCommand, void> {
  constructor(
    private readonly reader: SelectionReader,
    private readonly secrets: SelectionSecrets,
    private readonly codes: PromoCodeReader,
    private readonly locks: EventLocks,
    private readonly selections: SelectionRepository,
    private readonly ids: IdGenerator,
    private readonly unitOfWork: UnitOfWork,
    private readonly clock: Clock,
  ) {}

  /**
   * @throws {SelectionNotFoundError} le secret n'ouvre pas la sélection.
   * @throws {PromoCodeNotValidError} code inconnu, archivé ou hors de sa fenêtre.
   * @throws {SelectionExpiredError} l'échéance est passée.
   * @throws {SelectionClosedError} le paiement est engagé ou terminé.
   * @throws {PromoAlreadyAppliedError} un autre code est déjà posé.
   * @throws {PromoCodeUsedUpError} le code a servi autant de fois que prévu.
   */
  async execute({ selectionId, secret, code }: ApplyPromoCodeCommand): Promise<void> {
    const seen = assertSecretOpens(this.secrets, await this.reader.byId(selectionId), secret);
    const lookup = promoCodeLookup(code);
    const found = lookup === null ? null : await this.codes.inServiceByCode(seen.eventId, lookup);
    if (found === null || found.legalEntityId !== seen.legalEntityId) {
      throw new PromoCodeNotValidError();
    }
    const at = this.clock.now();
    const terms = PromoCode.restore(found).termsForUseAt(at);
    await this.unitOfWork.run(async () => {
      const event = await this.locks.share(seen.eventId);
      if (event?.cancelled !== false) {
        throw new RegistrationClosedError("La vente de cette soirée est fermée.");
      }
      const selection = await this.selections.loadForUpdate(selectionId);
      if (selection === null) {
        throw new SelectionNotFoundError();
      }
      if (selection.applyPromo(terms, this.ids.next(), at)) {
        await this.selections.save(selection);
      }
    });
  }
}
