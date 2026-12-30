import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../platform/database/prisma.service.js";
import { IdGenerator } from "../../../platform/id/id-generator.js";
import type { PaymentMandate, ReplacedMandateProof } from "../domain/entities/payment-mandate.js";
import { MandateProofChangedError } from "../domain/errors/mandate-proof-errors.js";
import {
  MandateProofCorrections,
  type ProofCorrectionTrace,
} from "../domain/ports/mandate-proof-corrections.js";

/**
 * La pièce et la date neuves, **conditionnées** à ce qu'on remplace : le mandat
 * encore actif, et portant toujours l'ancienne pièce. Puis l'ancienne, archivée.
 */
@Injectable()
export class PrismaMandateProofCorrections extends MandateProofCorrections {
  constructor(
    private readonly prisma: PrismaService,
    private readonly ids: IdGenerator,
  ) {
    super();
  }

  async record(
    mandate: PaymentMandate,
    replaced: ReplacedMandateProof,
    trace: ProofCorrectionTrace,
  ): Promise<void> {
    const snapshot = mandate.toSnapshot();
    const written = await this.prisma.paymentMandate.updateMany({
      where: {
        id: snapshot.id,
        status: "active",
        proofStorageKey: replaced.proof?.storageKey ?? null,
      },
      data: {
        proofStorageKey: snapshot.proofStorageKey,
        proofFileName: snapshot.proofFileName,
        acceptedAt: snapshot.acceptedAt,
      },
    });
    if (written.count === 0) {
      throw new MandateProofChangedError();
    }
    if (replaced.proof === null) {
      return;
    }
    await this.prisma.paymentMandateReplacedProof.create({
      data: {
        id: this.ids.next(),
        mandateId: snapshot.id,
        storageKey: replaced.proof.storageKey,
        fileName: replaced.proof.fileName,
        signedAt: replaced.signedAt,
        replacedAt: trace.at,
        replacedByStaffId: trace.staffUserId,
        reason: trace.reason,
      },
    });
  }
}
