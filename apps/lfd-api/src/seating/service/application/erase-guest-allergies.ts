import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import type { PlanTarget } from "../../plan/application/plan-desk.js";
import { ServiceDesk } from "./service-desk.js";

export class EraseGuestAllergiesCommand {
  constructor(
    readonly target: PlanTarget,
    readonly guestRef: string,
  ) {}
}

/**
 * Le convive retire son accord : sa réponse disparaît, il redevient « sans
 * réponse ». Jamais refusé — ni billet annulé, ni soirée sans repas ne doivent
 * retenir une donnée de santé. Déjà effacée, rien ne s'écrit.
 */
@CommandHandler(EraseGuestAllergiesCommand)
export class EraseGuestAllergiesHandler implements ICommandHandler<
  EraseGuestAllergiesCommand,
  void
> {
  constructor(private readonly desk: ServiceDesk) {}

  execute({ target, guestRef }: EraseGuestAllergiesCommand): Promise<void> {
    return this.desk.keepAllergies(target, guestRef, () => null);
  }
}
