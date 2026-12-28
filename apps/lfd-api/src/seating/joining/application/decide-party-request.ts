import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import type { PlanTarget } from "../../plan/application/plan-desk.js";
import { SeatingWalls } from "../../shared/application/seating-walls.js";
import { PartyRequestDesk } from "./party-request-desk.js";

export class DecidePartyRequestCommand {
  constructor(
    readonly target: PlanTarget,
    readonly requestId: string,
    readonly accepted: boolean,
  ) {}
}

/**
 * L'équipe répond à une demande de réunion. Accepter réunit les deux tablées sans
 * déplacer personne ; le verrou de l'une couvre l'ensemble, comme quand l'équipe
 * les réunit à la main. La même réponse, refaite, ne s'écrit pas.
 */
@CommandHandler(DecidePartyRequestCommand)
export class DecidePartyRequestHandler implements ICommandHandler<DecidePartyRequestCommand, void> {
  constructor(
    private readonly walls: SeatingWalls,
    private readonly desk: PartyRequestDesk,
  ) {}

  /**
   * @throws {SeatingSubjectNotFoundError}
   * @throws {PartyRequestNotFoundError} inconnue, ou sans objet.
   * @throws {PartyRequestAlreadyDecidedError} l'autre réponse est déjà donnée.
   */
  async execute({ target, requestId, accepted }: DecidePartyRequestCommand): Promise<void> {
    const { application } = await this.walls.subject(target.subject, target.staffUserId);
    await this.desk.decide(target.subject, application, requestId, accepted);
  }
}
