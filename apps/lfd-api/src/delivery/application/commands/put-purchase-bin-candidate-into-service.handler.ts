import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../platform/database/unit-of-work.js";
import { DomainEventPublisher } from "../../../platform/events/domain-event-publisher.js";
import { IdGenerator } from "../../../platform/id/id-generator.js";
import { CREATED_ID_REPLAY, OncePerIntent } from "../../../platform/intent/once-per-intent.js";
import { intentSubject } from "../../../platform/intent/intent-subject.js";
import { Clock } from "../../../platform/time/clock.js";
import { StaffAuthorDirectory } from "../../../staff/directory/domain/staff-author-directory.js";
import { BinTypeAddedEvent } from "../../domain/events/bin-type.events.js";
import { PurchaseBinCandidatePurchasedEvent } from "../../domain/events/purchase-candidate.events.js";
import { BinTypeRepository } from "../../domain/ports/bin-type.repository.js";
import { PurchaseBinCandidateRepository } from "../../domain/ports/purchase-bin-candidate.repository.js";
import { declareBinType, enterBinCatalogue } from "../bin-type-support.js";
import { deliveryAuthorOf } from "../delivery-author.js";
import { loadBinCandidate } from "../purchase-candidate-support.js";
import { PutPurchaseBinCandidateIntoServiceCommand } from "./put-purchase-bin-candidate-into-service.command.js";

/**
 * Un format de bac candidat est acheté : le type entre au catalogue par la
 * même construction qu'un ajout direct (mêmes refus, même fait
 * `delivery_bin_type.added`), et le candidat est marqué acheté — dans la même
 * unité de travail, avec la clé d'intention. Le candidat reste dans la
 * bibliothèque ; le type ne garde aucun lien vers lui (B-D2).
 *
 * @throws {PurchaseCandidateNotFoundError}
 * @throws {PurchaseCandidateAlreadyPurchasedError}
 * @throws {PurchaseCandidateArchivedNotPurchasableError}
 * @throws {BinTypeNameTakenError} et les refus de la fiche d'un type de bac,
 *   comme `AddBinTypeHandler`.
 */
@CommandHandler(PutPurchaseBinCandidateIntoServiceCommand)
export class PutPurchaseBinCandidateIntoServiceHandler implements ICommandHandler<
  PutPurchaseBinCandidateIntoServiceCommand,
  string
> {
  constructor(
    private readonly candidates: PurchaseBinCandidateRepository,
    private readonly types: BinTypeRepository,
    private readonly directory: StaffAuthorDirectory,
    private readonly ids: IdGenerator,
    private readonly clock: Clock,
    private readonly events: DomainEventPublisher,
    private readonly uow: UnitOfWork,
    private readonly intents: OncePerIntent,
  ) {}

  execute(command: PutPurchaseBinCandidateIntoServiceCommand): Promise<string> {
    return this.intents.runSealed(
      {
        actorId: command.staffUserId,
        key: command.intentKey,
        gesture: "delivery.purchase_bin_candidate.put_into_service",
        subject: intentSubject(command.candidateId, command.payload),
      },
      CREATED_ID_REPLAY,
      (seal) => this.put(command, seal),
    );
  }

  private async put(
    command: PutPurchaseBinCandidateIntoServiceCommand,
    seal: (id: string) => Promise<void>,
  ): Promise<string> {
    const author = await deliveryAuthorOf(this.directory, command.staffUserId);
    const at = this.clock.now();
    const binType = declareBinType(command.payload, this.ids.next(), at);
    await this.uow.run(async () => {
      const candidate = await loadBinCandidate(this.candidates, command.candidateId);
      candidate.markPurchased(at, author, binType.id);
      await enterBinCatalogue(this.types, binType);
      await this.events.publishTraced(new BinTypeAddedEvent(binType));
      await this.candidates.save(candidate);
      await this.events.publishTraced(new PurchaseBinCandidatePurchasedEvent(candidate));
      await seal(binType.id);
    });
    return binType.id;
  }
}
