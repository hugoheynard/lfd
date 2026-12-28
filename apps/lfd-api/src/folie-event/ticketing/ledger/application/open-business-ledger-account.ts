import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { EntityNames } from "../../../../legal-entities/channels/readings/entity-names.js";
import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { Clock } from "../../../../platform/time/clock.js";
import { CompanyWalls } from "../../../programme/channels/index.js";
import { BusinessLedgerAccount } from "../domain/business-ledger-account.js";
import { DEFAULT_BUSINESS_ACCOUNT, DEFAULT_PERSON_ACCOUNT } from "../domain/ledger-codes.js";
import { BusinessLedgerAccountRepository } from "../domain/ports/business-ledger-accounts.ports.js";
import { LedgerSettingsReader } from "../domain/ports/ledger-settings.ports.js";
import { walledEntity } from "./ledger-support.js";

export class OpenBusinessLedgerAccountCommand {
  constructor(
    readonly legalEntityId: string,
    readonly siren: string,
    readonly code: string,
    readonly staffUserId: string,
  ) {}
}

/**
 * **Ouvre le compte individuel d'une société acheteuse** — une fois : le même
 * code redemandé ne change rien, un autre est refusé. Il vaut pour les
 * fichiers suivants ; une commande déjà partie garde son compte.
 *
 * @throws {LedgerEntityNotFoundError}
 * @throws {BusinessAccountAlreadyOpenError}
 * @throws {BusinessAccountIsCommonError}
 * @throws {BusinessAccountCodeTakenError}
 */
@CommandHandler(OpenBusinessLedgerAccountCommand)
export class OpenBusinessLedgerAccountHandler implements ICommandHandler<
  OpenBusinessLedgerAccountCommand,
  void
> {
  constructor(
    private readonly walls: CompanyWalls,
    private readonly names: EntityNames,
    private readonly settings: LedgerSettingsReader,
    private readonly accounts: BusinessLedgerAccountRepository,
    private readonly uow: UnitOfWork,
    private readonly clock: Clock,
  ) {}

  async execute(command: OpenBusinessLedgerAccountCommand): Promise<void> {
    const entity = await walledEntity(
      await this.walls.of(command.staffUserId),
      this.names,
      command.legalEntityId,
    );
    await this.uow.run(async () => {
      const existing = await this.accounts.load(entity.id, command.siren);
      if (existing !== null) {
        existing.confirm(command.code);
        return;
      }
      const settings = await this.settings.of(entity.id);
      const account = BusinessLedgerAccount.open(
        {
          legalEntityId: entity.id,
          siren: command.siren,
          code: command.code,
          openedAt: this.clock.now(),
          openedByStaffId: command.staffUserId,
        },
        {
          personAccount: settings?.personAccount ?? DEFAULT_PERSON_ACCOUNT,
          businessAccount: settings?.businessAccount ?? DEFAULT_BUSINESS_ACCOUNT,
        },
      );
      await this.accounts.open(account);
    });
  }
}
