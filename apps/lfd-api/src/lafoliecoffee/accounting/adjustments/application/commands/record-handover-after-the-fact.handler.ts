import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { OncePerIntent } from "../../../../../platform/intent/once-per-intent.js";
import { CREATED_ID_REPLAY } from "../../../application/created-id-replay.js";
import { AdjustmentReason } from "../../domain/value-objects/adjustment-reason.js";
import { HandoverAfterTheFactRecorder } from "../services/handover-after-the-fact-recorder.js";
import { RecordHandoverAfterTheFactCommand } from "./record-handover-after-the-fact.command.js";

/**
 * **Enregistrer après coup le retrait d'une commande** (rattrapage T2 de
 * `documentation/comptabilite/facturation/le-pointage-et-les-rattrapages.md`).
 *
 * Le motif se juge d'abord, avant toute intention ni transaction ; le geste
 * est celui de {@link HandoverAfterTheFactRecorder}, que le geste groupé
 * appelle aussi. La cloche sonne pour cette commande, après la validation.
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
    private readonly recorder: HandoverAfterTheFactRecorder,
    private readonly intents: OncePerIntent,
  ) {}

  // `async` : un motif refusé rend une promesse rejetée, jamais une exception synchrone.
  async execute(command: RecordHandoverAfterTheFactCommand): Promise<string> {
    const input = {
      orderId: command.orderId,
      staffUserId: command.staffUserId,
      intentKey: command.intentKey,
      reason: AdjustmentReason.of(command.reasonCode, command.reasonText),
      handedOverAt: command.handedOverAt,
      ring: true,
    };
    return await this.intents.runSealed(
      this.recorder.intentOf(input),
      CREATED_ID_REPLAY,
      async (seal) => (await this.recorder.record(input, seal)).adjustmentId,
    );
  }
}
