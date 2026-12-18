import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../platform/database/unit-of-work.js";
import { DomainEventPublisher } from "../../../platform/events/domain-event-publisher.js";
import { IdGenerator } from "../../../platform/id/id-generator.js";
import { CREATED_ID_REPLAY, OncePerIntent } from "../../../platform/intent/once-per-intent.js";
import { intentSubject } from "../../../platform/intent/intent-subject.js";
import { Clock } from "../../../platform/time/clock.js";
import { StaffAuthorDirectory } from "../../../staff/directory/domain/staff-author-directory.js";
import { VehicleAddedEvent } from "../../domain/events/vehicle.events.js";
import { PurchaseVehicleCandidatePurchasedEvent } from "../../domain/events/purchase-candidate.events.js";
import { PurchaseVehicleCandidateRepository } from "../../domain/ports/purchase-vehicle-candidate.repository.js";
import { VehicleRepository } from "../../domain/ports/vehicle.repository.js";
import { deliveryAuthorOf } from "../delivery-author.js";
import { loadVehicleCandidate } from "../purchase-candidate-support.js";
import { enterFleet, registerVehicle } from "../vehicle-support.js";
import { AddPurchaseVehicleCandidateToFleetCommand } from "./add-purchase-vehicle-candidate-to-fleet.command.js";

/**
 * Un véhicule candidat est acheté : le véhicule entre dans la flotte par la
 * même construction qu'un ajout direct (mêmes refus, même fait
 * `delivery_vehicle.added`), et le candidat est marqué acheté — dans la même
 * unité de travail, avec la clé d'intention. Le candidat reste dans la
 * bibliothèque ; le véhicule ne garde aucun lien vers lui (B-D2).
 *
 * @throws {PurchaseCandidateNotFoundError}
 * @throws {PurchaseCandidateAlreadyPurchasedError}
 * @throws {PurchaseCandidateArchivedNotPurchasableError}
 * @throws {LicensePlateAlreadyInServiceError} et les refus de la fiche d'un
 *   véhicule, comme `AddVehicleHandler`.
 */
@CommandHandler(AddPurchaseVehicleCandidateToFleetCommand)
export class AddPurchaseVehicleCandidateToFleetHandler implements ICommandHandler<
  AddPurchaseVehicleCandidateToFleetCommand,
  string
> {
  constructor(
    private readonly candidates: PurchaseVehicleCandidateRepository,
    private readonly vehicles: VehicleRepository,
    private readonly directory: StaffAuthorDirectory,
    private readonly ids: IdGenerator,
    private readonly clock: Clock,
    private readonly events: DomainEventPublisher,
    private readonly uow: UnitOfWork,
    private readonly intents: OncePerIntent,
  ) {}

  execute(command: AddPurchaseVehicleCandidateToFleetCommand): Promise<string> {
    return this.intents.runSealed(
      {
        actorId: command.staffUserId,
        key: command.intentKey,
        gesture: "delivery.purchase_vehicle_candidate.add_to_fleet",
        subject: intentSubject(command.candidateId, command.payload),
      },
      CREATED_ID_REPLAY,
      (seal) => this.add(command, seal),
    );
  }

  private async add(
    command: AddPurchaseVehicleCandidateToFleetCommand,
    seal: (id: string) => Promise<void>,
  ): Promise<string> {
    const author = await deliveryAuthorOf(this.directory, command.staffUserId);
    const at = this.clock.now();
    const vehicle = registerVehicle(command.payload, this.ids.next(), at);
    await this.uow.run(async () => {
      const candidate = await loadVehicleCandidate(this.candidates, command.candidateId);
      candidate.markPurchased(at, author, vehicle.id);
      await enterFleet(this.vehicles, vehicle);
      await this.events.publishTraced(new VehicleAddedEvent(vehicle));
      await this.candidates.save(candidate);
      await this.events.publishTraced(new PurchaseVehicleCandidatePurchasedEvent(candidate));
      await seal(vehicle.id);
    });
    return vehicle.id;
  }
}
