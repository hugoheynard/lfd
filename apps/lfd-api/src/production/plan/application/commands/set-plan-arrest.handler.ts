import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { DomainEventPublisher } from "../../../../platform/events/domain-event-publisher.js";
import { Clock } from "../../../../platform/time/clock.js";
import { StaffAuthorDirectory } from "../../../../staff/directory/domain/staff-author-directory.js";
import { PlanArrestSetting } from "../../domain/entities/plan-arrest-setting.js";
import { PlanArrestSettingUpdatedEvent } from "../../domain/events/plan-arrest-setting.events.js";
import { PlanArrestSettingReader } from "../../domain/ports/plan-arrest-setting.reader.js";
import { PlanArrestSettingRepository } from "../../domain/ports/plan-arrest-setting.repository.js";
import { PlanStopRules } from "../services/plan-stop-rules.js";
import { SetPlanArrestCommand } from "./set-plan-arrest.command.js";

/**
 * Pose qui arrête le plan. L'état remplacé est relu dans la transaction, et
 * l'écriture part avec son fait — un journal en panne annule le réglage.
 * Reposer l'état en vigueur n'écrit rien et ne journalise rien.
 *
 * @throws {InvalidFallbackTimeError} l'heure du secours n'est pas `HH:MM`.
 * @throws {ManualArrestWithoutCutoffError} manuel, sans heure limite générale.
 */
@CommandHandler(SetPlanArrestCommand)
export class SetPlanArrestHandler implements ICommandHandler<SetPlanArrestCommand, void> {
  constructor(
    private readonly reader: PlanArrestSettingReader,
    private readonly settings: PlanArrestSettingRepository,
    private readonly stopRules: PlanStopRules,
    private readonly authors: StaffAuthorDirectory,
    private readonly events: DomainEventPublisher,
    private readonly clock: Clock,
    private readonly uow: UnitOfWork,
  ) {}

  async execute(command: SetPlanArrestCommand): Promise<void> {
    const next = PlanArrestSetting.of(command.choice);
    // Sans règle générale, aucune heure n'arrête le plan (`planStopRules`).
    next.ensureReachable((await this.stopRules.rules()).length > 0);
    await this.uow.run(async () => {
      const previous = (await this.reader.current()) ?? PlanArrestSetting.defaults();
      if (previous.equals(next)) {
        return;
      }
      const authors = await this.authors.identify([command.staffUserId]);
      await this.settings.save(next, this.clock.now(), {
        staffUserId: command.staffUserId,
        name: authors.nameOf(command.staffUserId),
      });
      await this.events.publishTraced(new PlanArrestSettingUpdatedEvent(next, previous));
    });
  }
}
