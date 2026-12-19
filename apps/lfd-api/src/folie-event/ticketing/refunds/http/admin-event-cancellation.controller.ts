import { Controller, Get, Param } from "@nestjs/common";
import { QueryBus } from "@nestjs/cqrs";

import { AgentRead } from "../../../../platform/agent-reads/agent-read.decorator.js";
import { AdminSurface } from "../../../../platform/auth/admin-surface.decorator.js";
import { StaffUserId } from "../../../../platform/auth/staff.decorator.js";
import type {
  FolieEventCancellationPreviewView,
  FolieEventRefundTrackingView,
} from "../application/cancellation.views.js";
import { PreviewEventCancellationQuery } from "../application/preview-event-cancellation.js";
import { TrackEventRefundsQuery } from "../application/track-event-refunds.js";

/**
 * **Annuler une soirée payante : avant et après** (`plan-e5.md`, § 6.4 et
 * § 7), sous `/folie-event/admin` et le droit `folie_event_refunds` : l'aperçu
 * que la validation relit, et le suivi de l'exécuteur. Un événement d'une
 * autre société répond 404.
 */
@Controller("admin")
@AdminSurface("folie_event_refunds")
export class AdminEventCancellationController {
  constructor(private readonly queries: QueryBus) {}

  @Get("events/:id/cancellation-preview")
  @AgentRead(
    "L'aperçu de l'annulation d'une soirée payante de Folie Event : commandes, billets et montant à rendre, billets entrés et commandes sans place laissés à part",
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
    "Le suivi des remboursements d'une soirée annulée de Folie Event : commandes traitées, restantes, montant demandé et rendu",
  )
  tracking(
    @Param("id") id: string,
    @StaffUserId() staffUserId: string,
  ): Promise<FolieEventRefundTrackingView> {
    return this.queries.execute<TrackEventRefundsQuery, FolieEventRefundTrackingView>(
      new TrackEventRefundsQuery(id, staffUserId),
    );
  }
}
