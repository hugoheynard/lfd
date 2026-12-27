import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { intentSubject } from "../../../../platform/intent/intent-subject.js";
import { NOTHING_TO_REPLAY, OncePerIntent } from "../../../../platform/intent/once-per-intent.js";
import { Journal } from "../../../../platform/journal/journal.js";
import { Clock } from "../../../../platform/time/clock.js";
import { TicketingKeyMaker } from "../domain/ports/ticketing-key-maker.js";
import { TicketingKeyRingRepository } from "../domain/ports/ticketing-key-ring.repository.js";
import { keyRotated } from "../domain/ticketing-key-facts.js";
import type { TicketingKeyPurpose } from "../domain/ticketing-key.js";
import { TicketingKeysApplied } from "./ticketing-keys-applied.js";

export class RotateTicketingKeyCommand {
  constructor(
    readonly purpose: TicketingKeyPurpose,
    readonly staffUserId: string,
    readonly intentKey: string,
  ) {}
}

/**
 * **Changer la clé** (`plan-cles-des-billets.md`, § 5) : une neuve, qui servira
 * dans 48 heures pour le QR, aussitôt pour les liens. Ce que l'ancienne a signé
 * marche toujours.
 *
 * La relecture suit l'intention, et n'est pas dans le geste : rejouée après un
 * « pas encore appliqué », la même demande ne crée rien et relit.
 */
@CommandHandler(RotateTicketingKeyCommand)
export class RotateTicketingKeyHandler implements ICommandHandler<RotateTicketingKeyCommand, void> {
  constructor(
    private readonly rings: TicketingKeyRingRepository,
    private readonly maker: TicketingKeyMaker,
    private readonly journal: Journal,
    private readonly unitOfWork: UnitOfWork,
    private readonly intents: OncePerIntent,
    private readonly applied: TicketingKeysApplied,
    private readonly clock: Clock,
  ) {}

  /**
   * @throws {TicketingKeyAlreadyWaitingError} une clé neuve attend déjà son heure.
   * @throws {TicketingKeysNotAppliedError} enregistré, mais la relecture a échoué.
   */
  async execute(command: RotateTicketingKeyCommand): Promise<void> {
    await this.intents.runSealed(
      {
        actorId: command.staffUserId,
        key: command.intentKey,
        gesture: "folie-event.ticketing-key.rotate",
        subject: intentSubject("folie-event-ticketing-key", command.purpose),
      },
      NOTHING_TO_REPLAY,
      (seal) => this.rotate(command, seal),
    );
    await this.applied.confirm();
  }

  private rotate(
    { purpose, staffUserId }: RotateTicketingKeyCommand,
    seal: (result: void) => Promise<void>,
  ): Promise<void> {
    return this.unitOfWork.run(async () => {
      const ring = await this.rings.loadForUpdate(purpose);
      const key = ring.rotate(this.maker, { at: this.clock.now(), by: staffUserId });
      await this.rings.save(ring);
      await this.journal.append(keyRotated(purpose, key));
      await seal();
    });
  }
}
