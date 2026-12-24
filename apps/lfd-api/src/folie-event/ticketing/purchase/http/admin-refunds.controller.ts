import { Controller, Get, HttpCode, HttpStatus, Param, Post } from "@nestjs/common";
import { CommandBus, QueryBus } from "@nestjs/cqrs";

import { AgentRead } from "../../../../platform/agent-reads/agent-read.decorator.js";
import { AdminSurface } from "../../../../platform/auth/admin-surface.decorator.js";
import { StaffUserId } from "../../../../platform/auth/staff.decorator.js";
import { Idempotent } from "../../../../platform/shared/http/idempotent.decorator.js";
import { ListRefundsDueQuery } from "../application/list-refunds-due.js";
import { MarkRefundedByHandCommand } from "../application/mark-refunded-by-hand.js";
import type { FolieEventRefundDueView } from "../application/purchase.views.js";

/**
 * **« À rembourser »** (`plan-e4.md`, § 13, point 5), sous `/folie-event/admin` :
 * le droit des inscrits — la liste montre des noms et des e-mails —, et le mur
 * entre sociétés : un événement ou une commande d'une autre société répond 404.
 */
@Controller("admin")
@AdminSurface("folie_event_guests")
export class AdminRefundsController {
  constructor(
    private readonly commands: CommandBus,
    private readonly queries: QueryBus,
  ) {}

  @Get("events/:id/refunds-due")
  @AgentRead(
    "Les commandes payées d'un événement de Folie Events dont l'argent est à rendre à la main : payées sans place, ou dont un billet payé a été annulé",
  )
  refundsDue(
    @Param("id") id: string,
    @StaffUserId() staffUserId: string,
  ): Promise<readonly FolieEventRefundDueView[]> {
    return this.queries.execute<ListRefundsDueQuery, readonly FolieEventRefundDueView[]>(
      new ListRefundsDueQuery(id, staffUserId),
    );
  }

  /** L'équipe a remboursé dans le tableau de bord du prestataire, et le dit. */
  @Post("purchases/:id/refunded-by-hand")
  @HttpCode(HttpStatus.NO_CONTENT)
  @Idempotent(
    "par nature : une commande déjà remboursée à la main ne change plus, et le fait ne s'inscrit qu'au passage",
  )
  async refundedByHand(@Param("id") id: string, @StaffUserId() staffUserId: string): Promise<void> {
    await this.commands.execute<MarkRefundedByHandCommand, void>(
      new MarkRefundedByHandCommand(id, staffUserId),
    );
  }
}
