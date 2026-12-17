import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { intentSubject } from "../../../../platform/intent/intent-subject.js";
import { CREATED_ID_REPLAY, OncePerIntent } from "../../../../platform/intent/once-per-intent.js";
import { IdGenerator } from "../../../../platform/id/id-generator.js";
import { ProgrammeDesk } from "../../shared/application/programme-desk.js";
import { RecurringEvent } from "../domain/entities/recurring-event.js";
import { RecurringEventRepository } from "../domain/ports/recurring-event.repository.js";
import { RECURRING_FACTS } from "../domain/recurring-facts.js";
import { RecurringChoiceReader, type RecurringPlanPayload } from "./recurring-choices.js";
import { recurringFact } from "./recurring-support.js";

export interface DeclareRecurringEventPayload extends RecurringPlanPayload {
  readonly legalEntityId: string;
}

export class DeclareRecurringEventCommand {
  constructor(
    readonly payload: DeclareRecurringEventPayload,
    readonly staffUserId: string,
    readonly intentKey: string,
  ) {}
}

/** Règle un rendez-vous. Aucune date n'est créée : on voit d'abord le calendrier. */
@CommandHandler(DeclareRecurringEventCommand)
export class DeclareRecurringEventHandler implements ICommandHandler<
  DeclareRecurringEventCommand,
  string
> {
  constructor(
    private readonly desk: ProgrammeDesk,
    private readonly repository: RecurringEventRepository,
    private readonly choices: RecurringChoiceReader,
    private readonly ids: IdGenerator,
    private readonly intents: OncePerIntent,
  ) {}

  execute(command: DeclareRecurringEventCommand): Promise<string> {
    return this.intents.runSealed(
      {
        actorId: command.staffUserId,
        key: command.intentKey,
        gesture: "folie-event.recurring-event.declare",
        subject: intentSubject("folie-event-recurring-event", command.payload),
      },
      CREATED_ID_REPLAY,
      (seal) => this.declare(command, seal),
    );
  }

  private async declare(
    { payload, staffUserId }: DeclareRecurringEventCommand,
    seal: (id: string) => Promise<void>,
  ): Promise<string> {
    const { legalEntityId, venueId, themeIds, ...settings } = payload;
    const scope = await this.desk.scopeToCreateIn(legalEntityId, staffUserId);
    const choices = await this.choices.read({ venueId, themeIds }, scope);
    const recurring = RecurringEvent.declare(
      { id: this.ids.next(), legalEntityId },
      settings,
      choices,
      () => this.ids.next(),
    );
    await this.desk.write(async () => {
      await this.repository.insert(recurring, scope);
      await seal(recurring.id);
      return recurringFact(recurring, RECURRING_FACTS.declared);
    });
    return recurring.id;
  }
}
