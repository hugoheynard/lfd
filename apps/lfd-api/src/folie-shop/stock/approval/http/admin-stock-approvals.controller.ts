import { Body, Controller, Get, HttpCode, Put } from "@nestjs/common";
import { CommandBus, QueryBus } from "@nestjs/cqrs";
import { AgentRead } from "../../../../platform/agent-reads/agent-read.decorator.js";
import { z } from "zod";

import { AdminSurface } from "../../../../platform/auth/admin-surface.decorator.js";
import { StaffUserId } from "../../../../platform/auth/staff.decorator.js";
import { Idempotent } from "../../../../platform/shared/http/idempotent.decorator.js";
import { ZodBody } from "../../../../platform/shared/http/zod-body.pipe.js";
import {
  GetApprovalThresholdQuery,
  type ApprovalThresholdView,
} from "../application/get-approval-threshold.js";
import {
  ListPendingApprovalsQuery,
  type PendingApprovalsView,
} from "../application/list-pending-approvals.js";
import { SetApprovalThresholdCommand } from "../application/set-approval-threshold.js";

export const thresholdSchema = z.strictObject({ amountCents: z.number() });
type ThresholdBody = z.infer<typeof thresholdSchema>;

/** Ce qui attend, sans ses lignes : la fiche de chacun les donne. Les millicentimes en texte. */
export interface PendingApprovalsBody {
  readonly counts: readonly PendingItemBody[];
  readonly writeOffs: readonly PendingItemBody[];
}

interface PendingItemBody {
  readonly id: string;
  readonly reference: string;
  readonly locationName: string;
  readonly lines: number;
  readonly valueMillicents: string;
}

/**
 * **Le seuil d'approbation, et ce qui attend** (`plan-stock.md`, § 5.8).
 *
 * Monté sous `/folie-shop` : `/folie-shop/admin/stock-value/approvals`. Des
 * montants : le droit est `folie_shop_stock_value`.
 */
@Controller("admin/stock-value/approvals")
@AdminSurface("folie_shop_stock_value")
export class AdminStockApprovalsController {
  constructor(
    private readonly commands: CommandBus,
    private readonly queries: QueryBus,
  ) {}

  @Get()
  @AgentRead(
    "Les inventaires et les pertes de la Folie Shop qui attendent l'accord d'une deuxième personne",
  )
  async pending(): Promise<PendingApprovalsBody> {
    const { counts, writeOffs } = await this.queries.execute<
      ListPendingApprovalsQuery,
      PendingApprovalsView
    >(new ListPendingApprovalsQuery());
    return {
      counts: counts.map(({ id, reference, location, gaps, absoluteMillicents }) => ({
        ...{ id, reference, locationName: location.name, lines: gaps.length },
        valueMillicents: String(absoluteMillicents),
      })),
      writeOffs: writeOffs.map(({ id, reference, location, lines, totalMillicents }) => ({
        ...{ id, reference, locationName: location.name, lines: lines.length },
        valueMillicents: String(totalMillicents),
      })),
    };
  }

  /** `null` : pas réglé, et tout écart attend une approbation. */
  @Get("threshold")
  @AgentRead("Le montant au-dessus duquel un écart de stock de la Folie Shop demande un accord")
  threshold(): Promise<ApprovalThresholdView> {
    return this.queries.execute<GetApprovalThresholdQuery, ApprovalThresholdView>(
      new GetApprovalThresholdQuery(),
    );
  }

  @Put("threshold")
  @HttpCode(204)
  @Idempotent("pose une valeur : le même seuil ne change rien")
  async setThreshold(
    @Body(new ZodBody(thresholdSchema)) body: ThresholdBody,
    @StaffUserId() staffUserId: string,
  ): Promise<void> {
    await this.commands.execute<SetApprovalThresholdCommand, void>(
      new SetApprovalThresholdCommand(body.amountCents, staffUserId),
    );
  }
}
