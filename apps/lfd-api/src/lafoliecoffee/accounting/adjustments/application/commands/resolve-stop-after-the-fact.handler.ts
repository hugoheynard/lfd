import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import {
  StopAdjustmentDesk,
  type StopAdjustmentResolution,
} from "../../../../../delivery/channels/commerce/index.js";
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
import { resolvedStopNotice } from "../services/adjustment-notices.js";
import { ResolveStopAfterTheFactCommand } from "./resolve-stop-after-the-fact.command.js";

/** Le nom stable du geste, dans le registre des intentions. */
export const RESOLVE_STOP_AFTER_THE_FACT_GESTURE = "accounting.adjustments.resolve-stop";

/**
 * **Constater après coup l'arrêt resté ouvert d'une tournée partie**
 * (rattrapages T3 à T5 du plan
 * `documentation/comptabilite/facturation/plan-pointage-avant-facture.md`,
 * § 13.2, § 18 et § 19).
 *
 * La forme de « Enregistrer le retrait » : le motif se juge d'abord, avant la
 * transaction. Puis une transaction : le guichet de la livraison verrouille
 * la tournée, clôt l'arrêt sur l'issue — et, pour une remise, fait attester
 * le retrait après coup, ou, pour une marchandise rapportée, rend la garde au
 * retrait —, la trace `accounting_adjustment` s'écrit, l'intention se scelle.
 * L'arrêt, ses effets et la trace partent ensemble, ou aucun. La cloche
 * sonne après la validation et dit l'issue : un geste refusé ne prévient
 * personne.
 *
 * Une fois par intention : un double clic rend le même rattrapage ; la même
 * clé avec une autre issue, un autre motif ou une autre heure est un 409.
 *
 * Rend l'identifiant du rattrapage tracé.
 *
 * @throws {AdjustmentReasonInvalidError} et les refus du guichet de la livraison.
 */
@CommandHandler(ResolveStopAfterTheFactCommand)
export class ResolveStopAfterTheFactHandler implements ICommandHandler<
  ResolveStopAfterTheFactCommand,
  string
> {
  constructor(
    private readonly desk: StopAdjustmentDesk,
    private readonly ledger: AccountingAdjustmentLedger,
    private readonly bell: AdjustmentBell,
    private readonly fall: PointageFall,
    private readonly intents: OncePerIntent,
    private readonly ids: IdGenerator,
    private readonly clock: Clock,
    private readonly uow: UnitOfWork,
  ) {}

  execute(command: ResolveStopAfterTheFactCommand): Promise<string> {
    const { resolution } = command;
    return this.intents.runSealed(
      {
        actorId: command.staffUserId,
        key: command.intentKey,
        gesture: RESOLVE_STOP_AFTER_THE_FACT_GESTURE,
        subject: intentSubject(
          command.stopId,
          resolution.outcome,
          command.reasonCode,
          command.reasonText.trim(),
          resolution.outcome === "handed_over"
            ? (resolution.handedOverAt?.toISOString() ?? null)
            : null,
        ),
      },
      CREATED_ID_REPLAY,
      (seal) => this.resolve(command, seal),
    );
  }

  private resolve(
    command: ResolveStopAfterTheFactCommand,
    seal: (id: string) => Promise<void>,
  ): Promise<string> {
    // Le motif se juge avant la transaction : un refus rend l'intention sans
    // avoir rien ouvert.
    const reason = AdjustmentReason.of(command.reasonCode, command.reasonText);
    return this.uow.run(async () => {
      const resolved = await this.desk.resolveAfterTheFact(
        command.stopId,
        command.staffUserId,
        deskResolutionOf(command, reason),
      );
      const adjustment = AccountingAdjustment.stopResolved({
        id: this.ids.next(),
        orderId: resolved.orderId,
        outcome: resolved.outcome,
        reason,
        staffUserId: command.staffUserId,
        recordedAt: this.clock.now(),
        intentKey: command.intentKey,
      });
      await this.ledger.record(adjustment);
      // Rattrapé après pointage : le pointage tombe dans la même unité (§ 28).
      await this.fall.drop(resolved.orderId, "adjusted", adjustment.recordedAt);
      this.bell.ringAfterCommit(resolvedStopNotice({ ...resolved, adjustment }));
      await seal(adjustment.id);
      return adjustment.id;
    });
  }
}

/** Ce que le guichet reçoit : pour une remise, l'heure et le motif que le retrait gravera. */
function deskResolutionOf(
  command: ResolveStopAfterTheFactCommand,
  reason: AdjustmentReason,
): StopAdjustmentResolution {
  const { resolution } = command;
  return resolution.outcome === "handed_over"
    ? { outcome: "handed_over", handedOverAt: resolution.handedOverAt, reason: reason.describe() }
    : resolution;
}
