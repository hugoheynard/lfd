import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { Journal } from "../../../../platform/journal/journal.js";
import { Clock } from "../../../../platform/time/clock.js";
import { STOCK_GESTURE_FACTS } from "../../shared/domain/stock-gesture-facts.js";
import { ApprovalThresholdRepository } from "../domain/ports/approval-threshold.repository.js";

const THRESHOLD_SUBJECT = "folie_shop_stock_setting";
const THRESHOLD_ID = "approval_threshold";
const THRESHOLD_LABEL = "Seuil d'approbation";

export class SetApprovalThresholdCommand {
  constructor(
    readonly amountCents: number,
    readonly staffUserId: string,
  ) {}
}

/**
 * Règle le seuil au-dessus duquel un écart d'inventaire ou une perte attend
 * une autre personne (`plan-stock.md`, § 5.8). Le journal dit qu'il a changé,
 * jamais à combien : le coût est une information de direction.
 */
@CommandHandler(SetApprovalThresholdCommand)
export class SetApprovalThresholdHandler implements ICommandHandler<
  SetApprovalThresholdCommand,
  void
> {
  constructor(
    private readonly thresholds: ApprovalThresholdRepository,
    private readonly journal: Journal,
    private readonly uow: UnitOfWork,
    private readonly clock: Clock,
  ) {}

  async execute({ amountCents, staffUserId }: SetApprovalThresholdCommand): Promise<void> {
    await this.uow.run(async () => {
      const threshold = await this.thresholds.load();
      if (!threshold.change(amountCents, staffUserId, this.clock.now())) {
        return;
      }
      await this.thresholds.save(threshold);
      await this.journal.append({
        type: STOCK_GESTURE_FACTS.approvalThresholdSet,
        subjectType: THRESHOLD_SUBJECT,
        subjectId: THRESHOLD_ID,
        payload: { subjectLabel: THRESHOLD_LABEL },
      });
    });
  }
}
