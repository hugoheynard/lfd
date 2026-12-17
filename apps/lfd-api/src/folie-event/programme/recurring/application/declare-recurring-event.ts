import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { intentSubject } from "../../../../platform/intent/intent-subject.js";
import { CREATED_ID_REPLAY, OncePerIntent } from "../../../../platform/intent/once-per-intent.js";
import { IdGenerator } from "../../../../platform/id/id-generator.js";
import { choiceOf, EventChoiceReader } from "../../event/application/event-choices.js";
import type { Choice } from "../../event/domain/entities/event-choices.js";
import { ProgrammeDesk } from "../../shared/application/programme-desk.js";
import { VenueNotFoundError } from "../../venue/domain/errors/venue-errors.js";
import type { CompanyScope } from "../../access/domain/company-scope.js";
import { ThemeReader } from "../../theme/domain/ports/theme.reader.js";
import { ThemeNotFoundError } from "../../theme/domain/errors/theme-errors.js";
import { RecurringEvent } from "../domain/entities/recurring-event.js";
import type { RecurringSettingsInput } from "../domain/entities/recurring-settings.js";
import { RecurringEventRepository } from "../domain/ports/recurring-event.repository.js";
import { RECURRING_FACTS } from "../domain/recurring-facts.js";
import { recurringFact } from "./recurring-support.js";

export interface DeclareRecurringEventPayload extends RecurringSettingsInput {
  readonly legalEntityId: string;
  readonly venueId: string;
  /** La rotation ; vide, aucune date n'a de thème. */
  readonly themeIds: readonly string[];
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
    private readonly choices: EventChoiceReader,
    private readonly themes: ThemeReader,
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
    const venue = choiceOf(await this.choices.venue(venueId, scope));
    if (venue === null) {
      throw new VenueNotFoundError();
    }
    const rotation = await this.rotationOf(themeIds, scope);
    const recurring = RecurringEvent.declare(
      { id: this.ids.next(), legalEntityId },
      settings,
      { venue, rotation },
      () => this.ids.next(),
    );
    await this.desk.write(async () => {
      await this.repository.insert(recurring, scope);
      await seal(recurring.id);
      return recurringFact(recurring, RECURRING_FACTS.declared);
    });
    return recurring.id;
  }

  /** Un même thème peut y revenir. @throws {ThemeNotFoundError} inconnu, ou hors périmètre. */
  private async rotationOf(
    themeIds: readonly string[],
    scope: CompanyScope,
  ): Promise<readonly Choice[]> {
    const found = await this.themes.among([...new Set(themeIds)], scope);
    const byId = new Map(found.map((theme) => [theme.id, choiceOf(theme)]));
    return themeIds.map((id) => {
      const choice = byId.get(id) ?? null;
      if (choice === null) {
        throw new ThemeNotFoundError();
      }
      return choice;
    });
  }
}
