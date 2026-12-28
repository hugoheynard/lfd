import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { intentSubject } from "../../../../platform/intent/intent-subject.js";
import { NOTHING_TO_REPLAY, OncePerIntent } from "../../../../platform/intent/once-per-intent.js";
import { Journal } from "../../../../platform/journal/journal.js";
import { Clock } from "../../../../platform/time/clock.js";
import { TicketingKeyNotFoundError } from "../domain/key-errors.js";
import { TicketingKeyMaker } from "../domain/ports/ticketing-key-maker.js";
import { TicketingKeyRingRepository } from "../domain/ports/ticketing-key-ring.repository.js";
import { keyWithdrawn } from "../domain/ticketing-key-facts.js";
import { TicketingKeysApplied } from "./ticketing-keys-applied.js";

export class WithdrawTicketingKeyCommand {
  constructor(
    readonly keyId: string,
    readonly staffUserId: string,
    readonly intentKey: string,
  ) {}
}

/**
 * **Retirer une clé volée** (`plan-cles-des-billets.md`, § 5) : ce qu'elle a
 * signé ne marche plus, pour toutes les sociétés. S'il n'en reste aucune
 * lisible, une neuve signe aussitôt.
 *
 * Sur une clé déjà retirée, il réussit sans rien écrire et relit : c'est ainsi
 * qu'on recommence après un « pas encore appliqué », l'écran rechargé.
 */
@CommandHandler(WithdrawTicketingKeyCommand)
export class WithdrawTicketingKeyHandler implements ICommandHandler<
  WithdrawTicketingKeyCommand,
  void
> {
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
   * @throws {TicketingKeyNotFoundError} aucune clé sous cet identifiant.
   * @throws {TicketingKeysNotAppliedError} enregistré, mais la relecture a échoué.
   */
  async execute(command: WithdrawTicketingKeyCommand): Promise<void> {
    await this.intents.runSealed(
      {
        actorId: command.staffUserId,
        key: command.intentKey,
        gesture: "folie-event.ticketing-key.withdraw",
        subject: intentSubject("folie-event-ticketing-key", command.keyId),
      },
      NOTHING_TO_REPLAY,
      (seal) => this.withdraw(command, seal),
    );
    await this.applied.confirm();
  }

  private withdraw(
    { keyId, staffUserId }: WithdrawTicketingKeyCommand,
    seal: (result: void) => Promise<void>,
  ): Promise<void> {
    return this.unitOfWork.run(async () => {
      const ring = await this.rings.loadHoldingForUpdate(keyId);
      if (ring === null) {
        throw new TicketingKeyNotFoundError(keyId);
      }
      if (!ring.hasWithdrawn(keyId)) {
        ring.withdraw(keyId, this.maker, { at: this.clock.now(), by: staffUserId });
        await this.rings.save(ring);
        await this.journal.append(keyWithdrawn(ring.purpose, keyId, ring.toInsert().length > 0));
      }
      await seal();
    });
  }
}
