import {
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  UseInterceptors,
} from "@nestjs/common";
import { CommandBus, QueryBus } from "@nestjs/cqrs";

import { AgentRead } from "../../../../platform/agent-reads/agent-read.decorator.js";
import { AdminSurface } from "../../../../platform/auth/admin-surface.decorator.js";
import { StaffUserId } from "../../../../platform/auth/staff.decorator.js";
import { Idempotent } from "../../../../platform/shared/http/idempotent.decorator.js";
import { TicketingKeysMissingInterceptor } from "../../keys/http/keys-missing.interceptor.js";
import { RetryCancellationRefundCommand } from "../application/retry-cancellation-refund.js";
import type {
  FolieEventCancellationPreviewView,
  FolieEventRefundTrackingView,
} from "../application/cancellation.views.js";
import { PreviewEventCancellationQuery } from "../application/preview-event-cancellation.js";
import { TrackEventRefundsQuery } from "../application/track-event-refunds.js";

/**
 * **Annuler une soirée payante : avant et après** (`plan-e5.md`, § 6.4 et
 * § 7), sous `/folie-event/admin` et le droit `folie_event_refunds` : l'aperçu
 * que la validation relit, le suivi de l'exécuteur, et la relance d'une
 * commande qu'il a mise de côté. Un événement d'une autre société répond 404.
 */
@Controller("admin")
@AdminSurface("folie_event_refunds")
@UseInterceptors(TicketingKeysMissingInterceptor)
export class AdminEventCancellationController {
  constructor(
    private readonly queries: QueryBus,
    private readonly commands: CommandBus,
  ) {}

  @Get("events/:id/cancellation-preview")
  @AgentRead(
    "L'aperçu de l'annulation d'une soirée payante de Folie Events : commandes, billets et montant à rendre, billets entrés et commandes sans place laissés à part",
  )
  preview(
    @Param("id") id: string,
    @StaffUserId() staffUserId: string,
  ): Promise<FolieEventCancellationPreviewView> {
    return this.queries.execute<PreviewEventCancellationQuery, FolieEventCancellationPreviewView>(
      new PreviewEventCancellationQuery(id, staffUserId),
    );
  }

  /** Sans décision d'annulation payante, `cancellation` est `null`. */
  @Get("events/:id/refund-tracking")
  @AgentRead(
    "Le suivi des remboursements d'une soirée annulée de Folie Events : commandes traitées, restantes, montant demandé et rendu",
  )
  tracking(
    @Param("id") id: string,
    @StaffUserId() staffUserId: string,
  ): Promise<FolieEventRefundTrackingView> {
    return this.queries.execute<TrackEventRefundsQuery, FolieEventRefundTrackingView>(
      new TrackEventRefundsQuery(id, staffUserId),
    );
  }

  /** Une commande mise de côté après trop d'échecs revient au balayage, son compte à zéro. */
  @Post("event-cancellations/:cancellationId/purchases/:purchaseId/retry")
  @HttpCode(HttpStatus.NO_CONTENT)
  @Idempotent("pose un état : une commande déjà relancée ne s'écrit ni ne se journalise")
  async retry(
    @Param("cancellationId") cancellationId: string,
    @Param("purchaseId") purchaseId: string,
    @StaffUserId() staffUserId: string,
  ): Promise<void> {
    await this.commands.execute<RetryCancellationRefundCommand, void>(
      new RetryCancellationRefundCommand(cancellationId, purchaseId, staffUserId),
    );
  }
}
