import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { Clock } from "../../../../platform/time/clock.js";
import { DoorSessions } from "../../../programme/channels/index.js";
import { GuestDesk } from "../../shared/application/guest-desk.js";
import { DoorAccessNotFoundError } from "../domain/door-errors.js";
import { DoorAccessRepository } from "../domain/ports/door-access.repository.js";
import { DOOR_ACCESS_REVOKED, doorAccessFact } from "./door-facts.js";

export class RevokeDoorAccessCommand {
  constructor(
    readonly accessId: string,
    readonly staffUserId: string,
  ) {}
}

/**
 * **Couper l'accès d'un téléphone de porte** (`plan-e3.md`, § 3 question 3) :
 * il ne scanne plus et ne dépose plus rien, dès la requête suivante. Refait,
 * le geste ne fait rien et ne s'inscrit pas.
 */
@CommandHandler(RevokeDoorAccessCommand)
export class RevokeDoorAccessHandler implements ICommandHandler<RevokeDoorAccessCommand, void> {
  constructor(
    private readonly desk: GuestDesk,
    private readonly accesses: DoorAccessRepository,
    private readonly sessions: DoorSessions,
    private readonly clock: Clock,
  ) {}

  /** @throws {DoorAccessNotFoundError} l'accès n'existe pas, ou est hors du mur. */
  async execute({ accessId, staffUserId }: RevokeDoorAccessCommand): Promise<void> {
    const scope = await this.desk.scopeOf(staffUserId);
    const at = this.clock.now();
    await this.desk.write(async () => {
      const access = await this.accesses.load(accessId, scope.legalEntityIds);
      if (access === null) {
        throw new DoorAccessNotFoundError();
      }
      if (!access.revoke(staffUserId, at) || !(await this.accesses.saveRevocation(access))) {
        return null;
      }
      // Une séance retirée depuis : le fait garde la séance, sans titre.
      const session = await this.sessions.of(access.snapshot().sessionId, scope.legalEntityIds);
      return doorAccessFact(DOOR_ACCESS_REVOKED, access, session?.title.fr ?? null);
    });
  }
}
