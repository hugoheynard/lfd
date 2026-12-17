import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { Clock } from "../../../../platform/time/clock.js";
import { RecurringDates } from "../../event/domain/ports/recurring-dates.js";
import { ProgrammeDesk } from "../../shared/application/programme-desk.js";
import {
  ChangeBlockedError,
  PreparationInterruptedError,
  PreviewOutdatedError,
} from "../domain/errors/recurring-errors.js";
import { RecurringEventRepository } from "../domain/ports/recurring-event.repository.js";
import { RECURRING_FACTS } from "../domain/recurring-facts.js";
import type { DateEffect } from "../domain/services/effects-on-dates.js";
import { RecurringChange } from "./recurring-change.js";
import { RecurringChoiceReader, type RecurringPlanPayload } from "./recurring-choices.js";
import { BATCH_TIMEOUT_MS, RecurringDesk, recurringFact } from "./recurring-support.js";

/** Une date de l'aperçu, et la version qu'il montrait. */
export interface SeenDate {
  readonly id: string;
  readonly version: number;
}

export class ChangeRecurringEventCommand {
  constructor(
    readonly id: string,
    readonly payload: RecurringPlanPayload,
    readonly version: number,
    /** Toutes les dates de l'aperçu, touchées ou non. */
    readonly seen: readonly SeenDate[],
    readonly staffUserId: string,
  ) {}
}

/**
 * Valide un changement du rendez-vous, et le porte sur ses dates intactes. La
 * liste se recalcule sous le verrou : si elle n'est plus celle de l'aperçu, rien
 * ne s'écrit.
 */
@CommandHandler(ChangeRecurringEventCommand)
export class ChangeRecurringEventHandler implements ICommandHandler<
  ChangeRecurringEventCommand,
  void
> {
  constructor(
    private readonly programme: ProgrammeDesk,
    private readonly desk: RecurringDesk,
    private readonly repository: RecurringEventRepository,
    private readonly dates: RecurringDates,
    private readonly change: RecurringChange,
    private readonly choices: RecurringChoiceReader,
    private readonly clock: Clock,
  ) {}

  async execute(command: ChangeRecurringEventCommand): Promise<void> {
    const { id, seen, staffUserId } = command;
    const scope = await this.programme.scopeOf(staffUserId);
    await this.programme.write(
      async () => {
        const recurring = await this.desk.lock(id, scope);
        const load = () => this.dates.loadAll(id, scope);
        const applied = await this.change.apply(recurring, load, command, scope);
        if (applied === null) {
          return null;
        }
        const { changes, effects } = applied;
        assertAsPreviewed(effects, seen);
        assertNothingBlocks(effects);
        const touched = effects.filter(({ effect }) => effect.kind !== "kept");
        const now = this.clock.now();
        await this.repository.savePlan(recurring, scope, now);
        await this.dates.saveAll(
          touched.map(({ event }) => event),
          scope,
          now,
        );
        const count = (kind: DateEffect["effect"]["kind"]) =>
          touched.filter(({ effect }) => effect.kind === kind).length;
        return recurringFact(recurring, RECURRING_FACTS.changed, {
          changes: await this.choices.named(changes, scope),
          updatedDates: count("updated"),
          setAsideDates: count("set_aside"),
        });
      },
      { timeoutMs: BATCH_TIMEOUT_MS, onTimeout: () => new PreparationInterruptedError() },
    );
  }
}

/** @throws {PreviewOutdatedError} une date a changé, est apparue ou a disparu. */
function assertAsPreviewed(effects: readonly DateEffect[], seen: readonly SeenDate[]): void {
  const versions = new Map(seen.map(({ id, version }) => [id, version]));
  const same =
    versions.size === effects.length &&
    effects.every(({ event, seenVersion }) => versions.get(event.id) === seenVersion);
  if (!same) {
    throw new PreviewOutdatedError();
  }
}

/** @throws {ChangeBlockedError} chaque date qui retient le changement, nommée. */
function assertNothingBlocks(effects: readonly DateEffect[]): void {
  const blocking = effects.filter(({ effect }) => effect.kind === "blocking");
  if (blocking.length > 0) {
    throw new ChangeBlockedError(blocking.map(({ event }) => event.label));
  }
}
