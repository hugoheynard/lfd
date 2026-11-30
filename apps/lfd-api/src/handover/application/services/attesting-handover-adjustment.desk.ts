import { Injectable } from "@nestjs/common";

import {
  HandoverAdjustmentDesk,
  type HandoverAdjustmentDeclaration,
  type RecordedHandoverAdjustment,
} from "../../channels/commerce/handover-adjustment.desk.js";
import { OrderRoundHistoryReader } from "../../../delivery/channels/handover/index.js";
import { HandoverSubjectReader } from "../../channels/commerce/handover-subject.reader.js";
import { HandoverOrderNotFoundError } from "../../domain/errors/handover-errors.js";
import { HandoverAttestation } from "./handover-attestation.service.js";

/**
 * L'implémentation du guichet des rattrapages : le sujet relu au commerce,
 * « déjà sur une tournée ? » demandé à la livraison, puis
 * `HandoverAttestation.attestAfterTheFact` — le verrou, la course et le fait
 * de tout retrait. Tourne dans l'unité de travail de la comptabilité ; n'en
 * ouvre pas.
 */
@Injectable()
export class AttestingHandoverAdjustmentDesk extends HandoverAdjustmentDesk {
  constructor(
    private readonly subjects: HandoverSubjectReader,
    private readonly attestation: HandoverAttestation,
    private readonly rounds: OrderRoundHistoryReader,
  ) {
    super();
  }

  async recordAfterTheFact(
    orderId: string,
    staffUserId: string,
    declaration: HandoverAdjustmentDeclaration,
  ): Promise<RecordedHandoverAdjustment> {
    const subject = await this.subjects.byOrderId(orderId);
    if (subject === null) {
      throw new HandoverOrderNotFoundError(orderId);
    }
    const everOnRound =
      subject.fulfillmentMethod === "delivery" && (await this.rounds.everOnRound(orderId));
    const handover = await this.attestation.attestAfterTheFact(
      subject,
      declaration,
      staffUserId,
      everOnRound,
    );
    return { reference: handover.reference, handedOverAt: handover.handedOverAt };
  }
}
