import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { ObservedOrderRoundDesk } from "../../../../../delivery/channels/commerce/index.js";
import { HandoverAdjustmentDesk } from "../../../../../handover/channels/commerce/index.js";
import { UnitOfWork } from "../../../../../platform/database/unit-of-work.js";
import { IdGenerator } from "../../../../../platform/id/id-generator.js";
import { intentSubject } from "../../../../../platform/intent/intent-subject.js";
import { OncePerIntent } from "../../../../../platform/intent/once-per-intent.js";
import { Clock } from "../../../../../platform/time/clock.js";
import { CREATED_ID_REPLAY } from "../../../application/created-id-replay.js";
import { AccountingAdjustment } from "../../domain/entities/accounting-adjustment.js";
import { AccountingAdjustmentLedger } from "../../domain/ports/accounting-adjustment.ledger.js";
import { AdjustmentReason } from "../../domain/value-objects/adjustment-reason.js";
import { AdjustmentBell } from "../services/adjustment-bell.js";
import { PointageFall } from "../services/pointage-fall.js";
import { recordedHandoverNotice } from "../services/adjustment-notices.js";
import { RecordHandoverAfterTheFactCommand } from "./record-handover-after-the-fact.command.js";

/** Le nom stable du geste, dans le registre des intentions. */
export const RECORD_HANDOVER_AFTER_THE_FACT_GESTURE = "accounting.adjustments.record-handover";

/**
 * **Enregistrer après coup le retrait d'une commande** (rattrapage T2 du plan
 * `documentation/comptabilite/facturation/le-pointage-et-les-rattrapages.md`).
 *
 * Le motif se juge d'abord, avant la transaction. Puis une transaction :
 * le guichet du retrait atteste (verrou de la commande, règle du comptoir,
 * fait `handover.handed_over` à l'instant déclaré), le guichet de la livraison
 * est prévenu (`received`) et range la tournée restée au dépôt qui porte
 * encore la commande, la trace `accounting_adjustment` s'écrit, l'intention se
 * scelle. Le retrait, la tournée et la trace partent ensemble, ou aucun. La cloche sonne après la validation :
 * un geste refusé ne prévient personne.
 *
 * Une fois par intention : un double clic rend le même rattrapage ; la même
 * clé avec un autre motif ou une autre heure est un 409.
 *
 * Rend l'identifiant du rattrapage tracé.
 *
 * @throws {AdjustmentReasonInvalidError} et les refus des guichets du retrait et de la livraison.
 */
@CommandHandler(RecordHandoverAfterTheFactCommand)
export class RecordHandoverAfterTheFactHandler implements ICommandHandler<
  RecordHandoverAfterTheFactCommand,
  string
> {
  constructor(
    private readonly desk: HandoverAdjustmentDesk,
    private readonly rounds: ObservedOrderRoundDesk,
    private readonly ledger: AccountingAdjustmentLedger,
    private readonly bell: AdjustmentBell,
    private readonly fall: PointageFall,
    private readonly intents: OncePerIntent,
    private readonly ids: IdGenerator,
    private readonly clock: Clock,
    private readonly uow: UnitOfWork,
  ) {}

  execute(command: RecordHandoverAfterTheFactCommand): Promise<string> {
    return this.intents.runSealed(
      {
        actorId: command.staffUserId,
        key: command.intentKey,
        gesture: RECORD_HANDOVER_AFTER_THE_FACT_GESTURE,
        subject: intentSubject(
          command.orderId,
          command.reasonCode,
          command.reasonText.trim(),
          command.handedOverAt?.toISOString() ?? null,
        ),
      },
      CREATED_ID_REPLAY,
      (seal) => this.record(command, seal),
    );
  }

  private record(
    command: RecordHandoverAfterTheFactCommand,
    seal: (id: string) => Promise<void>,
  ): Promise<string> {
    // Le motif se juge avant la transaction : un refus rend l'intention sans
    // avoir rien ouvert.
    const reason = AdjustmentReason.of(command.reasonCode, command.reasonText);
    return this.uow.run(async () => {
      const recorded = await this.desk.recordAfterTheFact(command.orderId, command.staffUserId, {
        handedOverAt: command.handedOverAt,
        reason: reason.describe(),
      });
      await this.rounds.observe({
        orderId: command.orderId,
        observation: "received",
        staffUserId: command.staffUserId,
      });
      const adjustment = AccountingAdjustment.handoverRecorded({
        id: this.ids.next(),
        orderId: command.orderId,
        reason,
        staffUserId: command.staffUserId,
        recordedAt: this.clock.now(),
        intentKey: command.intentKey,
      });
      await this.ledger.record(adjustment);
      // Rattrapé après pointage : le pointage tombe dans la même unité (§ 28).
      await this.fall.drop(command.orderId, "adjusted", adjustment.recordedAt);
      this.bell.ringAfterCommit(
        recordedHandoverNotice({
          adjustment,
          reference: recorded.reference,
          handedOverAt: recorded.handedOverAt,
          timeKnown: command.handedOverAt !== null,
        }),
      );
      await seal(adjustment.id);
      return adjustment.id;
    });
  }
}
