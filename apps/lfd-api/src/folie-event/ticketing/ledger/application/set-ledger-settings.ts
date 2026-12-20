import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { EntityNames } from "../../../../legal-entities/channels/readings/entity-names.js";
import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { Clock } from "../../../../platform/time/clock.js";
import { CompanyWalls } from "../../../programme/channels/index.js";
import { LedgerSettings, type LedgerSettingsDraft } from "../domain/ledger-settings.js";
import { LedgerSettingsRepository } from "../domain/ports/ledger-settings.ports.js";
import { walledEntity } from "./ledger-support.js";

export class SetLedgerSettingsCommand {
  constructor(
    readonly legalEntityId: string,
    readonly draft: LedgerSettingsDraft,
    readonly staffUserId: string,
  ) {}
}

/**
 * **Pose les réglages du journal d'une société** : les premiers, ou de
 * nouveaux. Rejouée à l'identique, elle réécrit la même chose.
 *
 * @throws {LedgerEntityNotFoundError}
 * @throws {LedgerJournalFrozenError} le journal change après un premier fichier.
 * @throws {LedgerJournalTakenError} le journal est celui d'une autre société.
 */
@CommandHandler(SetLedgerSettingsCommand)
export class SetLedgerSettingsHandler implements ICommandHandler<SetLedgerSettingsCommand, void> {
  constructor(
    private readonly walls: CompanyWalls,
    private readonly names: EntityNames,
    private readonly settings: LedgerSettingsRepository,
    private readonly uow: UnitOfWork,
    private readonly clock: Clock,
  ) {}

  async execute(command: SetLedgerSettingsCommand): Promise<void> {
    const entity = await walledEntity(
      await this.walls.of(command.staffUserId),
      this.names,
      command.legalEntityId,
    );
    const author = { staffId: command.staffUserId, at: this.clock.now() };
    await this.uow.run(async () => {
      const current = await this.settings.load(entity.id);
      const next =
        current === null
          ? LedgerSettings.define(entity.id, command.draft, author)
          : current.revise(command.draft, author);
      await this.settings.save(next);
    });
  }
}
