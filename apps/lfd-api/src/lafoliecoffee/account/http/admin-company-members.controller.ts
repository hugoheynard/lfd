import { AdminSurface } from "../../../platform/auth/admin-surface.decorator.js";
import {
  inviteCompanyMemberPayloadSchema,
  type CompanyMemberInvitedView,
  type CompanyMemberView,
  type InviteCompanyMemberPayload,
} from "@lfd/contracts";
import { Body, Controller, Get, HttpCode, HttpStatus, Param, Post } from "@nestjs/common";
import { CommandBus, QueryBus } from "@nestjs/cqrs";

import { StaffUserId } from "../../../platform/auth/staff.decorator.js";
import { AcceptedReplay } from "../../../platform/shared/http/accepted-replay.decorator.js";
import { IntentKey } from "../../../platform/shared/http/intent-key.decorator.js";
import { ZodBody } from "../../../platform/shared/http/zod-body.pipe.js";
import { InviteCompanyMemberCommand } from "../application/commands/invite-company-member.command.js";
import { ListCompanyMembersQuery } from "../application/queries/list-company-members.query.js";
import { AgentRead } from "../../../platform/agent-reads/agent-read.decorator.js";

/**
 * Les **accès** à l'espace d'une société, côté staff.
 *
 * Contrôleur distinct des contacts (`company-contacts`) parce que ce sont deux
 * choses : un contact est quelqu'un qu'on appelle, un membre est quelqu'un qui
 * se connecte, commande, et voit les prix négociés. Les mêler ferait d'un
 * carnet d'adresses une liste de droits.
 */
@Controller("admin/companies/:companyId/members")
@AdminSurface("b2b_companies")
export class AdminCompanyMembersController {
  constructor(
    private readonly queries: QueryBus,
    private readonly commands: CommandBus,
  ) {}

  @Get()
  @AgentRead("Les personnes qui ont accès à l'espace d'un client")
  list(@Param("companyId") companyId: string): Promise<readonly CompanyMemberView[]> {
    return this.queries.execute<ListCompanyMembersQuery, readonly CompanyMemberView[]>(
      new ListCompanyMembersQuery(companyId),
    );
  }

  /**
   * Ouvre un accès — au détenteur, ou à un collègue.
   *
   * **Idempotent sur l'adresse** : ré-inviter quelqu'un ne crée pas de doublon,
   * ça lui renvoie un lien. C'est exactement ce qu'on veut du bouton
   * « Renvoyer », et ça évite d'avoir deux routes pour un même geste.
   */
  @Post()
  @AcceptedReplay(
    "OncePerIntent.run : son e-mail porte un lien de mot de passe, que la boîte d'envoi rangerait en clair ; une panne entre l'écriture et la résolution de l'intention, puis un rejeu après le bail, renvoie un second lien (l'accès, idempotent sur l'adresse, ne double pas)",
    "décidé par Hugo le 2026-11-12",
  )
  @HttpCode(HttpStatus.CREATED)
  invite(
    @StaffUserId() staffUserId: string,
    @IntentKey() intentKey: string,
    @Param("companyId") companyId: string,
    @Body(new ZodBody(inviteCompanyMemberPayloadSchema)) payload: InviteCompanyMemberPayload,
  ): Promise<CompanyMemberInvitedView> {
    return this.commands.execute<InviteCompanyMemberCommand, CompanyMemberInvitedView>(
      new InviteCompanyMemberCommand(
        companyId,
        payload.email,
        payload.firstName,
        payload.lastName,
        payload.phone,
        payload.role,
        staffUserId,
        intentKey,
      ),
    );
  }
}
