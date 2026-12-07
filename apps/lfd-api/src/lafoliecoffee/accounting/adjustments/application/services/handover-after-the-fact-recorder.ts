import { Injectable } from "@nestjs/common";

import { ObservedOrderRoundDesk } from "../../../../../delivery/channels/commerce/index.js";
import { HandoverAdjustmentDesk } from "../../../../../handover/channels/commerce/index.js";
import { UnitOfWork } from "../../../../../platform/database/unit-of-work.js";
import { IdGenerator } from "../../../../../platform/id/id-generator.js";
import { intentSubject } from "../../../../../platform/intent/intent-subject.js";
import type { GestureIntent } from "../../../../../platform/intent/gesture-intent.js";
import { Clock } from "../../../../../platform/time/clock.js";
import { AccountingAdjustment } from "../../domain/entities/accounting-adjustment.js";
import { AccountingAdjustmentLedger } from "../../domain/ports/accounting-adjustment.ledger.js";
import type { AdjustmentReason } from "../../domain/value-objects/adjustment-reason.js";
import { AdjustmentBell } from "./adjustment-bell.js";
import { recordedHandoverNotice } from "./adjustment-notices.js";
import { PointageFall } from "./pointage-fall.js";

/** Le nom stable du geste, dans le registre des intentions. */
export const RECORD_HANDOVER_AFTER_THE_FACT_GESTURE = "accounting.adjustments.record-handover";

/** Une commande à enregistrer après coup, le motif déjà jugé. */
export interface HandoverAfterTheFactInput {
  readonly orderId: string;
  readonly staffUserId: string;
  /** La clé d'intention de CETTE commande. */
  readonly intentKey: string;
  readonly reason: AdjustmentReason;
  /** L'heure du retrait si quelqu'un la connaît ; `null` : « heure non connue ». */
  readonly handedOverAt: Date | null;
  /** Faux : la cloche ne sonne pas pour cette commande, l'appelant sonne pour le lot. */
  readonly ring: boolean;
}

/** Ce qu'un enregistrement écrit rend : le rattrapage, et le numéro gravé par le retrait. */
export interface RecordedHandoverAfterTheFact {
  readonly adjustmentId: string;
  readonly reference: string;
}

/**
 * **Enregistrer après coup le retrait d'une commande** — le geste lui-même,
 * que le geste unitaire et le geste groupé appellent : les deux ne peuvent
 * pas diverger (`le-pointage-et-les-rattrapages.md`, « Enregistrer le
 * retrait »).
 *
 * Une transaction : le guichet du retrait atteste (verrou de la commande,
 * règle du comptoir, fait `handover.handed_over` à l'instant déclaré), le
 * guichet de la livraison est prévenu (`received`) et range la tournée
 * restée au dépôt qui porte encore la commande, la trace
 * `accounting_adjustment` s'écrit, le pointage vivant tombe, l'intention se
 * scelle. Tout part ensemble, ou rien. La cloche sonne après la validation :
 * un geste refusé ne prévient personne.
 *
 * L'intention reste à l'appelant, qui la scelle par `runSealed` autour de
 * `record` avec {@link HandoverAfterTheFactRecorder.intentOf} : une par
 * commande, même dans un lot.
 *
 * @throws les refus des guichets du retrait et de la livraison.
 */
@Injectable()
export class HandoverAfterTheFactRecorder {
  constructor(
    private readonly desk: HandoverAdjustmentDesk,
    private readonly rounds: ObservedOrderRoundDesk,
    private readonly ledger: AccountingAdjustmentLedger,
    private readonly bell: AdjustmentBell,
    private readonly fall: PointageFall,
    private readonly ids: IdGenerator,
    private readonly clock: Clock,
    private readonly uow: UnitOfWork,
  ) {}

  /**
   * L'intention d'une commande : le nom stable du geste et l'empreinte de son
   * contenu. Le geste unitaire et le geste groupé la scellent par
   * `OncePerIntent.runSealed`, autour de {@link record}.
   */
  intentOf(input: HandoverAfterTheFactInput): GestureIntent {
    return {
      actorId: input.staffUserId,
      key: input.intentKey,
      gesture: RECORD_HANDOVER_AFTER_THE_FACT_GESTURE,
      subject: intentSubject(
        input.orderId,
        input.reason.code,
        input.reason.text,
        input.handedOverAt?.toISOString() ?? null,
      ),
    };
  }

  /** Le geste, dans une unité de travail ; `seal` scelle l'intention de l'appelant dedans. */
  record(
    input: HandoverAfterTheFactInput,
    seal: (id: string) => Promise<void>,
  ): Promise<RecordedHandoverAfterTheFact> {
    return this.uow.run(async () => {
      const recorded = await this.desk.recordAfterTheFact(input.orderId, input.staffUserId, {
        handedOverAt: input.handedOverAt,
        reason: input.reason.describe(),
      });
      await this.rounds.observe({
        orderId: input.orderId,
        observation: "received",
        staffUserId: input.staffUserId,
      });
      const adjustment = AccountingAdjustment.handoverRecorded({
        id: this.ids.next(),
        orderId: input.orderId,
        reason: input.reason,
        staffUserId: input.staffUserId,
        recordedAt: this.clock.now(),
        intentKey: input.intentKey,
      });
      await this.ledger.record(adjustment);
      // Rattrapé après pointage : le pointage tombe dans la même unité (§ 28).
      await this.fall.drop(input.orderId, "adjusted", adjustment.recordedAt);
      if (input.ring) {
        this.bell.ringAfterCommit(
          recordedHandoverNotice({
            adjustment,
            reference: recorded.reference,
            handedOverAt: recorded.handedOverAt,
            timeKnown: input.handedOverAt !== null,
          }),
        );
      }
      await seal(adjustment.id);
      return { adjustmentId: adjustment.id, reference: recorded.reference };
    });
  }
}
