import { Controller, HttpCode, HttpStatus, Param, Put } from "@nestjs/common";
import { CommandBus } from "@nestjs/cqrs";

import { AdminSurface } from "../../../platform/auth/admin-surface.decorator.js";
import { StaffUserId } from "../../../platform/auth/staff.decorator.js";
import { Idempotent } from "../../../platform/shared/http/idempotent.decorator.js";
import { LinkCardAccountEntityCommand } from "../application/commands/link-card-account-entity.command.js";

/**
 * **Les sociétés d'un compte d'encaissement par carte**
 * (`documentation/folie-event/plan-e4.md`, § 6), sous la ressource
 * `payment_accounts` : rattacher, c'est décider qui encaisse pour une
 * société. Il n'y a pas de `DELETE` : on ne détache pas un compte.
 */
@Controller("payment/admin/card-accounts")
@AdminSurface("payment_accounts")
export class AdminCardAccountEntitiesController {
  constructor(private readonly commands: CommandBus) {}

  /**
   * Rattache le compte à la société. Refus : compte hors du registre ou
   * société inconnue (404) ; société archivée (409).
   */
  @Put(":account/entities/:legalEntityId")
  @HttpCode(HttpStatus.NO_CONTENT)
  @Idempotent("pose un état : une société déjà rattachée au compte ne s'écrit ni ne se journalise")
  async link(
    @Param("account") account: string,
    @Param("legalEntityId") legalEntityId: string,
    @StaffUserId() staffUserId: string,
  ): Promise<void> {
    await this.commands.execute<LinkCardAccountEntityCommand, void>(
      new LinkCardAccountEntityCommand(account, legalEntityId, staffUserId),
    );
  }
}
