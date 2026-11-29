import { Injectable } from "@nestjs/common";

import {
  DeclaredHandoverAttestor,
  type DeclaredHandover,
  type DeclaredHandoverRequest,
} from "../../../delivery/channels/handover/index.js";
import { HandoverSubjectReader } from "../../channels/commerce/handover-subject.reader.js";
import { HandoverOrderNotFoundError } from "../../domain/errors/handover-errors.js";
import { HandoverAttestation } from "./handover-attestation.service.js";

/**
 * **« Atteste cette remise, constatée après coup »** — la réponse du retrait
 * au canal de la livraison, quand la comptabilité constate qu'un arrêt resté
 * ouvert a bien été remis (`plan-pointage-avant-facture.md`, § 13.2, R2).
 *
 * Le sujet relu au commerce, puis `HandoverAttestation.attestAfterTheFactAtStop`
 * — le verrou de la commande, la course et le fait de tout retrait, la règle
 * de la porte. Tourne dans l'unité de travail de la livraison ; n'en ouvre pas.
 */
@Injectable()
export class HandoverDeclaredAttestor extends DeclaredHandoverAttestor {
  constructor(
    private readonly subjects: HandoverSubjectReader,
    private readonly attestation: HandoverAttestation,
  ) {
    super();
  }

  /** @throws {HandoverOrderNotFoundError} @throws {HandoverRefusedError} @throws {AfterTheFactDeclarationError} */
  async attestDeclared(request: DeclaredHandoverRequest): Promise<DeclaredHandover> {
    const subject = await this.subjects.byOrderId(request.orderId);
    if (subject === null) {
      throw new HandoverOrderNotFoundError(request.orderId);
    }
    const handover = await this.attestation.attestAfterTheFactAtStop(
      subject,
      { handedOverAt: request.handedOverAt, reason: request.reason },
      request.by,
      request.departedAt,
    );
    return {
      reference: handover.reference,
      handedOverAt: handover.handedOverAt,
      // L'heure est connue si et seulement si elle a été donnée : sans elle, le départ.
      timeKnown: request.handedOverAt !== null,
    };
  }
}
