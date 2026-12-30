import { instantToLocal, localToInstant } from "@lfd/contracts";
import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { FieldCipher } from "../../../../platform/crypto/field-cipher.js";
import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { DomainEventPublisher } from "../../../../platform/events/domain-event-publisher.js";
import { intentSubject } from "../../../../platform/intent/intent-subject.js";
import { NOTHING_TO_REPLAY, OncePerIntent } from "../../../../platform/intent/once-per-intent.js";
import { ScannedDocument } from "../../../../platform/shared/documents/scanned-document.js";
import { DocumentStore } from "../../../../platform/storage/document-store.js";
import { Clock } from "../../../../platform/time/clock.js";
import { MandateDateHolderReader } from "../../../accounting/domain/ports/mandate-date-holder.reader.js";
import type { PaymentMandate } from "../../domain/entities/payment-mandate.js";
import {
  MandateNotFoundError,
  MandateSignatureDateHeldError,
  MandateSignatureDayError,
} from "../../domain/errors/mandate-errors.js";
import { MandateProofCorrectedEvent } from "../../domain/events/payment-mandate.events.js";
import { PaymentMandateRepository } from "../../domain/payment-mandate.repository.js";
import { MandateProofCorrections } from "../../domain/ports/mandate-proof-corrections.js";
import { mandateCompanyOf } from "../mandate-journal-names.js";
import { discardUnrecordedProof } from "../mandate-proof-purge.js";
import { proofKeyFor } from "../mandate-proof-support.js";
import { CorrectMandateProofCommand } from "./correct-mandate-proof.command.js";

/**
 * Remplace le scan d'un mandat **actif**, et sa date de signature.
 *
 * Le scan se remplace dans tous les cas (décidé par Hugo le 2026-12-30) : il est
 * notre preuve, la banque ne le voit jamais. La **date**, elle, part à la banque
 * dans chaque prélèvement : elle ne change plus dès qu'un fichier a pu la porter
 * (`MandateDateHolderReader`). Même date saisie ⇒ rien à demander.
 *
 * L'ancienne pièce est archivée, jamais détruite.
 *
 * `@hors-transaction` le fichier part au stockage objet avant la transaction ;
 * si l'écriture échoue, il est retiré.
 */
@CommandHandler(CorrectMandateProofCommand)
export class CorrectMandateProofHandler implements ICommandHandler<
  CorrectMandateProofCommand,
  void
> {
  constructor(
    private readonly mandates: PaymentMandateRepository,
    private readonly corrections: MandateProofCorrections,
    private readonly dateHolders: MandateDateHolderReader,
    private readonly store: DocumentStore,
    private readonly cipher: FieldCipher,
    private readonly clock: Clock,
    private readonly events: DomainEventPublisher,
    private readonly uow: UnitOfWork,
    private readonly intents: OncePerIntent,
  ) {}

  execute(command: CorrectMandateProofCommand): Promise<void> {
    const { fileName, bytes, signedAt, reason } = command.correction;
    return this.intents.runSealed(
      {
        actorId: command.staffUserId,
        key: command.intentKey,
        gesture: CORRECT_PROOF_GESTURE,
        subject: intentSubject(
          command.companyId,
          command.mandateId,
          fileName,
          bytes,
          signedAt,
          reason,
        ),
      },
      NOTHING_TO_REPLAY,
      (seal) => this.correct(command, seal),
    );
  }

  private async correct(
    command: CorrectMandateProofCommand,
    seal: () => Promise<void>,
  ): Promise<void> {
    const { correction } = command;
    const mandate = await this.mandateOf(command);
    const now = this.clock.now();
    const signedAt = paperDay(correction.signedAt);
    // Refuser avant de ranger, y compris un fichier illisible.
    mandate.refuseUnlessCorrectable(signedAt, correction.proofRevision, now);
    await this.refuseHeldDate(mandate, signedAt);
    const document = ScannedDocument.create(correction.fileName, correction.bytes);

    const storageKey = await this.store.save(proofKeyFor(command.companyId, mandate.id, now), {
      bytes: this.cipher.sealBytes(document.bytes),
      contentType: "application/octet-stream",
    });
    try {
      await this.uow.run(async () => {
        // Relu dans la transaction : un lot a pu se constituer entre-temps.
        await this.refuseHeldDate(mandate, signedAt);
        await this.record(command, mandate, { storageKey, fileName: document.fileName }, now);
        await seal();
      });
    } catch (error) {
      await discardUnrecordedProof(this.store, mandate.id, storageKey);
      throw error;
    }
  }

  /** Le mandat désigné, et de CETTE société — un identifiant deviné ne suffit pas. */
  private async mandateOf(command: CorrectMandateProofCommand): Promise<PaymentMandate> {
    const mandate = await this.mandates.findById(command.mandateId);
    if (mandate === null || mandate.companyId !== command.companyId) {
      throw new MandateNotFoundError(command.companyId);
    }
    return mandate;
  }

  private async refuseHeldDate(mandate: PaymentMandate, signedAt: Date): Promise<void> {
    if (mandate.acceptedAt === null || mandate.signedOn(signedAt)) {
      return;
    }
    // Un mandat repris d'un autre créancier a déjà servi, ailleurs.
    const holder =
      mandate.creditorId === null ? "sent" : await this.dateHolders.holderOf(mandate.id);
    if (holder !== null) {
      throw new MandateSignatureDateHeldError(frenchDay(mandate.acceptedAt), holder);
    }
  }

  private async record(
    { correction, staffUserId, companyId }: CorrectMandateProofCommand,
    mandate: PaymentMandate,
    proof: { readonly storageKey: string; readonly fileName: string },
    now: Date,
  ): Promise<void> {
    const replaced = mandate.correctProof(
      {
        proof,
        signedAt: paperDay(correction.signedAt),
        proofRevision: correction.proofRevision,
      },
      now,
    );
    await this.corrections.record(mandate, replaced, {
      staffUserId,
      at: now,
      reason: correction.reason,
    });
    await this.events.publishTraced(
      new MandateProofCorrectedEvent(
        mandate.id,
        await mandateCompanyOf(this.mandates, companyId),
        mandate.reference,
        {
          fileName: proof.fileName,
          signedAt: correction.signedAt,
          previousSignedAt: instantToLocal(replaced.signedAt).day,
          reason: correction.reason,
        },
      ),
    );
  }
}

/** Le nom stable du geste, dans le registre des intentions. */
const CORRECT_PROOF_GESTURE = "payments.correct-mandate-proof";

const MIDNIGHT = "00:00";

/** Le jour du papier, à minuit heure de Paris. */
function paperDay(day: string): Date {
  const instant = localToInstant(day, MIDNIGHT);
  if (instant === null) {
    throw new MandateSignatureDayError(day);
  }
  return instant;
}

/** `26/11/2026` — le jour tel que l'équipe le lit. */
function frenchDay(instant: Date): string {
  return instantToLocal(instant).day.split("-").reverse().join("/");
}
