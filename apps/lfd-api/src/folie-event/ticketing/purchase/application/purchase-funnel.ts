import { Injectable } from "@nestjs/common";

import type { SubjectPaidOutcome } from "../../../../payment/channels/subjects/index.js";
import { Clock } from "../../../../platform/time/clock.js";
import { funnelPassages } from "../../funnel/domain/funnel-step.js";
import { FunnelTally } from "../../funnel/domain/ports/funnel-tally.js";
import type { SeatHoldState } from "../../selection/domain/seat-hold.js";
import { SelectionReader } from "../../selection/domain/ports/selection.reader.js";
import type { SelectionSnapshot } from "../../selection/domain/selection.js";
import { PurchaseReader } from "../domain/ports/purchase.reader.js";

/**
 * **Ce que l'encaissement compte du parcours** (`plan-e4.md`, § 5.7), dans la
 * transaction de `payment`, sous le verrou de la commande :
 *
 * - `paid` quand la commande donne ses billets (`applied`), une fois par
 *   séance ; une commande payée sans place ne le compte pas, elle est à rendre ;
 * - `failed` quand la banque refuse, à chaque refus : on réessaie sur la même
 *   intention (§ 5.3), et chaque essai refusé est un passage.
 */
@Injectable()
export class PurchaseFunnel {
  constructor(
    private readonly purchases: PurchaseReader,
    private readonly selections: SelectionReader,
    private readonly tally: FunnelTally,
    private readonly clock: Clock,
  ) {}

  async paid(
    selection: SelectionSnapshot,
    outcome: SubjectPaidOutcome,
  ): Promise<SubjectPaidOutcome> {
    if (outcome === "applied") {
      await this.count(selection, "converted", "paid");
    }
    return outcome;
  }

  async failed(purchaseId: string): Promise<void> {
    const purchase = await this.purchases.byId(purchaseId);
    const selection = purchase === null ? null : await this.selections.byId(purchase.selectionId);
    if (selection !== null) {
      await this.count(selection, "paying", "failed");
    }
  }

  private async count(
    selection: SelectionSnapshot,
    state: SeatHoldState,
    step: "paid" | "failed",
  ): Promise<void> {
    const sessions = selection.holds.filter((hold) => hold.state === state);
    await this.tally.count(
      funnelPassages(
        selection,
        sessions.map(({ sessionId }) => sessionId),
        step,
        this.clock.now(),
      ),
    );
  }
}
