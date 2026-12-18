import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { intentSubject } from "../../../../platform/intent/intent-subject.js";
import { NOTHING_TO_REPLAY, OncePerIntent } from "../../../../platform/intent/once-per-intent.js";
import { Journal } from "../../../../platform/journal/journal.js";
import { OrderNotFoundError } from "../../domain/errors/order-errors.js";
import { OrderThirdPartyReferenceRepository } from "../../domain/ports/order-third-party-reference.repository.js";
import { RecordThirdPartyReferenceCommand } from "./record-third-party-reference.command.js";

/** Le nom stable du geste, dans le registre des intentions. */
export const RECORD_THIRD_PARTY_REFERENCE_GESTURE = "orders.record-third-party-reference";

/** Le fait au journal de la commande — une fois par commande. */
export const THIRD_PARTY_REFERENCE_RECORDED = "order.third_party_reference_recorded";

const ORDER_SUBJECT = "order";

/**
 * **La référence de l'application tierce, notée après la passation**
 * (`commande-particulier-reglee-en-boutique.md`, § 8.2).
 *
 * Une transaction : la commande verrouillée, l'agrégat qui juge (réglée par
 * une application, référence encore vide, référence lisible), l'écriture de la
 * seule colonne, le fait au journal de la commande et le sceau de
 * l'intention. La base le redit : le déclencheur refuse une référence posée
 * qui change.
 *
 * Une fois par intention : un double clic rend le même succès ; un second
 * geste sur une référence déjà notée est un 409 qui la cite.
 *
 * @throws {OrderNotFoundError} et les refus de `OrderThirdPartyReference.record`.
 */
@CommandHandler(RecordThirdPartyReferenceCommand)
export class RecordThirdPartyReferenceHandler implements ICommandHandler<
  RecordThirdPartyReferenceCommand,
  void
> {
  constructor(
    private readonly references: OrderThirdPartyReferenceRepository,
    private readonly journal: Journal,
    private readonly intents: OncePerIntent,
    private readonly uow: UnitOfWork,
  ) {}

  execute(command: RecordThirdPartyReferenceCommand): Promise<void> {
    return this.intents.runSealed(
      {
        actorId: command.staffUserId,
        key: command.intentKey,
        gesture: RECORD_THIRD_PARTY_REFERENCE_GESTURE,
        subject: intentSubject(command.orderId, command.orderReference),
      },
      NOTHING_TO_REPLAY,
      (seal) => this.record(command, seal),
    );
  }

  private record(
    command: RecordThirdPartyReferenceCommand,
    seal: (result: void) => Promise<void>,
  ): Promise<void> {
    return this.uow.run(async () => {
      const locked = await this.references.lock(command.orderId);
      if (locked === null) {
        throw new OrderNotFoundError(command.orderId);
      }
      const { thirdParty } = locked;
      const recorded = thirdParty.record(command.orderReference);
      await this.references.save(thirdParty);
      await this.journal.append({
        type: THIRD_PARTY_REFERENCE_RECORDED,
        subjectType: ORDER_SUBJECT,
        subjectId: command.orderId,
        payload: { subjectLabel: thirdParty.reference, orderReference: recorded },
        idempotencyKey: `${THIRD_PARTY_REFERENCE_RECORDED}:${command.orderId}`,
      });
      await seal(undefined);
    });
  }
}
