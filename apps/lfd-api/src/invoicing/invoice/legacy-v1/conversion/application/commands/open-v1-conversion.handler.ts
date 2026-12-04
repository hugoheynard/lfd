import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../../../platform/database/unit-of-work.js";
import { DomainEventPublisher } from "../../../../../../platform/events/domain-event-publisher.js";
import { intentSubject } from "../../../../../../platform/intent/intent-subject.js";
import {
  NOTHING_TO_REPLAY,
  OncePerIntent,
} from "../../../../../../platform/intent/once-per-intent.js";
import { Clock } from "../../../../../../platform/time/clock.js";
import { V1ConversionRunRepository } from "../../domain/ports/v1-conversion-run.repository.js";
import { V1ConversionOpenedEvent } from "../../domain/v1-conversion-events.js";
import { OpenV1ConversionCommand } from "./open-v1-conversion.command.js";

/**
 * **Ouvre l'interrupteur** : deux heures à partir de maintenant, l'essai
 * précédent effacé — une conversion demande un essai fait depuis
 * l'ouverture. Le fait `invoice.v1_conversion_opened` est écrit avec l'état,
 * et l'intention scellée dans la même transaction.
 */
@CommandHandler(OpenV1ConversionCommand)
export class OpenV1ConversionHandler implements ICommandHandler<OpenV1ConversionCommand, void> {
  constructor(
    private readonly runs: V1ConversionRunRepository,
    private readonly events: DomainEventPublisher,
    private readonly clock: Clock,
    private readonly uow: UnitOfWork,
    private readonly intents: OncePerIntent,
  ) {}

  async execute(command: OpenV1ConversionCommand): Promise<void> {
    return this.intents.runSealed(
      {
        actorId: command.staffUserId,
        key: command.intentKey,
        gesture: "invoicing.v1-conversion-open",
        subject: intentSubject("v1-conversion"),
      },
      NOTHING_TO_REPLAY,
      (seal) => this.open(command.staffUserId, seal),
    );
  }

  private async open(staffUserId: string, seal: (result: void) => Promise<void>): Promise<void> {
    const at = this.clock.now();
    await this.uow.run(async () => {
      const run = await this.runs.load();
      const until = run.open(at, staffUserId);
      await this.runs.save(run);
      await this.events.publishTraced(new V1ConversionOpenedEvent(at, until));
      await seal(undefined);
    });
  }
}
