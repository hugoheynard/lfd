import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { IdGenerator } from "../../../../platform/id/id-generator.js";
import { intentSubject } from "../../../../platform/intent/intent-subject.js";
import { OncePerIntent } from "../../../../platform/intent/once-per-intent.js";
import { shownOnceReplay } from "../../../../platform/intent/shown-once-replay.js";
import { Clock } from "../../../../platform/time/clock.js";
import { DoorSessions } from "../../../programme/channels/index.js";
import { GuestDesk } from "../../shared/application/guest-desk.js";
import { DoorAccess } from "../domain/door-access.js";
import { DoorOpeningAlreadyShownError, DoorSessionNotFoundError } from "../domain/door-errors.js";
import { DoorAccessRepository } from "../domain/ports/door-access.repository.js";
import { DoorSecrets } from "../domain/ports/door-secrets.js";
import type { FolieEventDoorAccessIssuedView } from "./door-access.views.js";
import { DOOR_ACCESS_ISSUED, doorAccessFact } from "./door-facts.js";

export class IssueDoorAccessCommand {
  constructor(
    readonly sessionId: string,
    readonly label: string,
    readonly staffUserId: string,
    readonly intentKey: string,
  ) {}
}

/** Le code n'est gardé nulle part, pas même au registre des intentions : un rejeu reçoit un 409. */
const ISSUED_REPLAY = shownOnceReplay<FolieEventDoorAccessIssuedView>(
  (issued) => ({ id: issued.id }),
  () => new DoorOpeningAlreadyShownError(),
);

/**
 * **Ouvrir l'accès d'un téléphone de porte** (`plan-e3.md`, § 7.1) : pour une
 * séance d'un événement publié ou suspendu, avant sa fin. Le code d'ouverture
 * est tiré, son empreinte rangée avec le fait dans la même transaction, puis
 * il est rendu en clair une seule fois.
 */
@CommandHandler(IssueDoorAccessCommand)
export class IssueDoorAccessHandler implements ICommandHandler<
  IssueDoorAccessCommand,
  FolieEventDoorAccessIssuedView
> {
  constructor(
    private readonly desk: GuestDesk,
    private readonly sessions: DoorSessions,
    private readonly accesses: DoorAccessRepository,
    private readonly secrets: DoorSecrets,
    private readonly ids: IdGenerator,
    private readonly intents: OncePerIntent,
    private readonly clock: Clock,
  ) {}

  execute(command: IssueDoorAccessCommand): Promise<FolieEventDoorAccessIssuedView> {
    return this.intents.runSealed(
      {
        actorId: command.staffUserId,
        key: command.intentKey,
        gesture: "folie-event.door.issue",
        subject: intentSubject("folie-event-door", command.sessionId, command.label),
      },
      ISSUED_REPLAY,
      (seal) => this.issue(command, seal),
    );
  }

  /**
   * @throws {DoorSessionNotFoundError} la séance n'existe pas, ou est hors du mur.
   * @throws {DoorEventNotOpenError} l'événement n'est ni publié ni suspendu.
   * @throws {DoorSessionOverError} la séance est finie.
   */
  private async issue(
    { sessionId, label, staffUserId }: IssueDoorAccessCommand,
    seal: (issued: FolieEventDoorAccessIssuedView) => Promise<void>,
  ): Promise<FolieEventDoorAccessIssuedView> {
    const scope = await this.desk.scopeOf(staffUserId);
    const session = await this.sessions.of(sessionId, scope.legalEntityIds);
    if (session === null) {
      throw new DoorSessionNotFoundError();
    }
    const openingCode = this.secrets.openingCode();
    const access = DoorAccess.issue({
      id: this.ids.next(),
      session,
      label,
      createdBy: staffUserId,
      openingHash: this.secrets.fingerprint(openingCode),
      at: this.clock.now(),
    });
    const issued = {
      id: access.id,
      openingCode,
      openingExpiresAt: access.snapshot().openingExpiresAt.toISOString(),
    };
    await this.desk.write(async () => {
      await this.accesses.add(access);
      await seal(issued);
      return doorAccessFact(DOOR_ACCESS_ISSUED, access, session.title.fr);
    });
    return issued;
  }
}
