import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { Clock } from "../../../../platform/time/clock.js";
import { CounterFichePromotionPolicyRepository } from "../../domain/ports/counter-fiche-promotion-policy.repository.js";
import { ChangeCounterFicheAudienceCommand } from "./change-counter-fiche-audience.command.js";

/**
 * **Change le réglage des fiches du comptoir** — chargé sous le verrou de sa
 * ligne, changé par l'agrégat, écrit avec son fait dans la boîte d'envoi, en
 * une transaction. Vaut pour les saisies faites après : une commande déjà
 * saisie garde son public.
 *
 * @throws {CounterFicheAudienceUnchangedError} le réglage dit déjà cette valeur.
 */
@CommandHandler(ChangeCounterFicheAudienceCommand)
export class ChangeCounterFicheAudienceHandler implements ICommandHandler<
  ChangeCounterFicheAudienceCommand,
  void
> {
  constructor(
    private readonly policies: CounterFichePromotionPolicyRepository,
    private readonly clock: Clock,
    private readonly uow: UnitOfWork,
  ) {}

  async execute(command: ChangeCounterFicheAudienceCommand): Promise<void> {
    const now = this.clock.now();
    await this.uow.run(async () => {
      const policy = await this.policies.loadLocked();
      await this.policies.save(policy.change(command.audience, command.staffUserId, now));
    });
  }
}
