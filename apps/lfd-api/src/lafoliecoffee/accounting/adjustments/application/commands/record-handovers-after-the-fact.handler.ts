import type { RecordHandoverBatchResult } from "@lfd/contracts";
import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";
import { v5 as uuidV5 } from "uuid";

import {
  GestureInFlightError,
  IntentAlreadySealedError,
  IntentKeyReusedError,
} from "../../../../../platform/intent/intent-errors.js";
import { BusinessError, DomainError } from "../../../../../platform/shared/errors/app-error.js";
import { OncePerIntent } from "../../../../../platform/intent/once-per-intent.js";
import { Clock } from "../../../../../platform/time/clock.js";
import { CREATED_ID_REPLAY } from "../../../application/created-id-replay.js";
import { handoverBatchOf } from "../../domain/services/handover-batch.js";
import { AdjustmentReason } from "../../domain/value-objects/adjustment-reason.js";
import { AdjustmentBell } from "../services/adjustment-bell.js";
import { recordedHandoverBatchNotice } from "../services/adjustment-notices.js";
import { HandoverAfterTheFactRecorder } from "../services/handover-after-the-fact-recorder.js";
import { RecordHandoversAfterTheFactCommand } from "./record-handovers-after-the-fact.command.js";

/**
 * **Enregistrer après coup le retrait de plusieurs commandes**
 * (`le-pointage-et-les-rattrapages.md`, « Enregistrer le retrait »).
 *
 * Le lot (sans doublon, borné) et le motif se jugent une fois, avant toute
 * commande : un refus ne touche à rien. Puis les commandes une à une, en
 * série, dans l'ordre reçu, chacune par le geste unitaire
 * ({@link HandoverAfterTheFactRecorder}) dans SA transaction : le lot ne tient
 * jamais les verrous de deux commandes à la fois.
 *
 * Chaque commande a sa propre intention, sous le nom du geste unitaire, avec
 * une clé dérivée (UUID v5 : espace = la clé de l'appel, nom = la commande) :
 * un appel rejoué rend les rattrapages déjà gardés sans rien réécrire, et une
 * commande refusée se réessaie avec la même clé.
 *
 * Le sort de chacune :
 * - enregistrée → `recorded` ;
 * - prise par un autre appel (intention en cours, déjà scellée ailleurs, ou
 *   même clé avec d'autres valeurs) → `in_flight` ; ces erreurs se testent
 *   AVANT la règle suivante, dont deux relèvent ;
 * - refusée par la règle (`DomainError`, `BusinessError`, dont
 *   `ResourceNotFoundError`) → `refused`, avec la phrase du geste unitaire ;
 * - toute autre erreur (panne, erreur technique) remonte et interrompt le
 *   lot : une panne ne se range jamais en refus. Les commandes déjà
 *   enregistrées le restent.
 *
 * Une notice de cloche pour l'appel, après la dernière validation, si cet
 * appel a écrit au moins une commande : un appel rejoué, qui ne rend que des
 * rattrapages gardés, ne sonne pas.
 *
 * @throws {HandoverBatchInvalidError} lot vide ou trop large.
 * @throws {AdjustmentReasonInvalidError} motif incomplet.
 */
@CommandHandler(RecordHandoversAfterTheFactCommand)
export class RecordHandoversAfterTheFactHandler implements ICommandHandler<
  RecordHandoversAfterTheFactCommand,
  readonly RecordHandoverBatchResult[]
> {
  constructor(
    private readonly recorder: HandoverAfterTheFactRecorder,
    private readonly intents: OncePerIntent,
    private readonly bell: AdjustmentBell,
    private readonly clock: Clock,
  ) {}

  async execute(
    command: RecordHandoversAfterTheFactCommand,
  ): Promise<readonly RecordHandoverBatchResult[]> {
    const batch = handoverBatchOf(command.orderIds);
    const reason = AdjustmentReason.of(command.reasonCode, command.reasonText);
    const results: RecordHandoverBatchResult[] = [];
    const references: string[] = [];
    for (const orderId of batch) {
      const outcome = await this.recordOne(command, reason, orderId);
      if (outcome.kind === "recorded") {
        if (outcome.reference !== null) {
          references.push(outcome.reference);
        }
        results.push({ orderId, outcome: "recorded", adjustmentId: outcome.adjustmentId });
      } else {
        results.push(outcome.result);
      }
    }
    if (references.length > 0) {
      this.bell.ringBatchAfterCommit(
        recordedHandoverBatchNotice({
          staffUserId: command.staffUserId,
          batchKey: command.batchKey,
          occurredAt: this.clock.now(),
          reason,
          references,
        }),
      );
    }
    return results;
  }

  /**
   * Une commande, dans sa transaction et sous sa propre intention. Le numéro
   * gravé n'est connu que d'une écriture ; une intention rejouée rend le
   * rattrapage d'avant sans lui (`reference` vaut alors `null`).
   */
  private async recordOne(
    command: RecordHandoversAfterTheFactCommand,
    reason: AdjustmentReason,
    orderId: string,
  ): Promise<OrderOutcome> {
    const input = {
      orderId,
      staffUserId: command.staffUserId,
      intentKey: orderIntentKey(command.batchKey, orderId),
      reason,
      handedOverAt: command.handedOverAt,
      ring: false,
    };
    let reference: string | null = null;
    try {
      const adjustmentId = await this.intents.runSealed(
        this.recorder.intentOf(input),
        CREATED_ID_REPLAY,
        async (seal) => {
          const recorded = await this.recorder.record(input, seal);
          reference = recorded.reference;
          return recorded.adjustmentId;
        },
      );
      return { kind: "recorded", adjustmentId, reference };
    } catch (error: unknown) {
      return { kind: "other", result: classify(orderId, error) };
    }
  }
}

/** Ce que devient une commande du lot, avant d'entrer dans la réponse. */
type OrderOutcome =
  | {
      readonly kind: "recorded";
      readonly adjustmentId: string;
      /** Le numéro gravé ; `null` sur une intention rejouée. */
      readonly reference: string | null;
    }
  | { readonly kind: "other"; readonly result: RecordHandoverBatchResult };

/** La clé d'intention d'une commande du lot : un UUID de 36 caractères, stable pour l'appel. */
export function orderIntentKey(batchKey: string, orderId: string): string {
  return uuidV5(orderId, batchKey);
}

/** Le sort d'une commande refusée ; ce qui n'est pas un refus de la règle remonte. */
function classify(orderId: string, error: unknown): RecordHandoverBatchResult {
  if (
    error instanceof GestureInFlightError ||
    error instanceof IntentKeyReusedError ||
    error instanceof IntentAlreadySealedError
  ) {
    return { orderId, outcome: "in_flight" };
  }
  if (error instanceof DomainError || error instanceof BusinessError) {
    return { orderId, outcome: "refused", message: error.message };
  }
  throw error;
}
