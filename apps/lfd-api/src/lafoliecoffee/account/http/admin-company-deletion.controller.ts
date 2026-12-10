import { type DeleteCompanyPayload, deleteCompanyPayloadSchema } from "@lfd/contracts";
import { Body, Controller, HttpCode, HttpStatus, Param, Post } from "@nestjs/common";
import { CommandBus } from "@nestjs/cqrs";

import { AdminSurface } from "../../../platform/auth/admin-surface.decorator.js";
import { StaffUserId } from "../../../platform/auth/staff.decorator.js";
import { Idempotent } from "../../../platform/shared/http/idempotent.decorator.js";
import { ZodBody } from "../../../platform/shared/http/zod-body.pipe.js";
import { DeleteCompanyCommand } from "../application/commands/delete-company.command.js";
import { RestoreCompanyCommand } from "../application/commands/restore-company.command.js";

/**
 * **Supprimer un compte, et le restaurer** — la zone de danger de la fiche
 * client. Une suppression douce : rien n'est effacé, le statut ne bouge pas.
 *
 * Même surface et même droit que la suspension et la résiliation
 * (`b2b_companies`, en écriture par le verbe) : ce sont les gestes de fin de vie
 * du même compte. Le contrôleur ne fait que le transport.
 *
 * Les chemins `archive` et `unarchive` restent servis à côté de `delete` et
 * `restore` le temps d'un déploiement : le back-office en ligne appelle encore
 * les anciens jusqu'à ce que le front qui appelle les nouveaux soit déployé.
 * Ils se retirent au déploiement suivant.
 */
@Controller("admin/companies")
@AdminSurface("b2b_companies")
export class AdminCompanyDeletionController {
  constructor(private readonly commands: CommandBus) {}

  /** Supprime un compte qui n'a jamais commandé ; le motif est obligatoire. */
  @Post([":companyId/delete", ":companyId/archive"])
  @HttpCode(HttpStatus.NO_CONTENT)
  @Idempotent(
    "supprime un compte : rejouée, le compte est déjà supprimé et le geste est refusé sans rien écrire",
  )
  async delete(
    @Param("companyId") companyId: string,
    @Body(new ZodBody(deleteCompanyPayloadSchema)) payload: DeleteCompanyPayload,
    @StaffUserId() staffUserId: string,
  ): Promise<void> {
    await this.commands.execute<DeleteCompanyCommand, void>(
      new DeleteCompanyCommand(companyId, payload.reason, staffUserId),
    );
  }

  /** Restaure un compte supprimé : il revient dans les listes, son statut intact. */
  @Post([":companyId/restore", ":companyId/unarchive"])
  @HttpCode(HttpStatus.NO_CONTENT)
  @Idempotent(
    "restaure un compte supprimé : rejouée, le compte n'est plus supprimé et le geste est refusé sans rien écrire",
  )
  async restore(@Param("companyId") companyId: string): Promise<void> {
    await this.commands.execute<RestoreCompanyCommand, void>(new RestoreCompanyCommand(companyId));
  }
}
