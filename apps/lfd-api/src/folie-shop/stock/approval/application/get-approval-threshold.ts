import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { ApprovalThresholdRepository } from "../domain/ports/approval-threshold.repository.js";

export class GetApprovalThresholdQuery {}

/** `null` : pas réglé, et tout écart attend une approbation. */
export interface ApprovalThresholdView {
  readonly amountCents: number | null;
}

@QueryHandler(GetApprovalThresholdQuery)
export class GetApprovalThresholdHandler implements IQueryHandler<
  GetApprovalThresholdQuery,
  ApprovalThresholdView
> {
  constructor(private readonly thresholds: ApprovalThresholdRepository) {}

  async execute(): Promise<ApprovalThresholdView> {
    return { amountCents: (await this.thresholds.load()).amountCents };
  }
}
