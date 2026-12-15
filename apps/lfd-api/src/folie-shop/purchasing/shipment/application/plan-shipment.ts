import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { IdGenerator } from "../../../../platform/id/id-generator.js";
import { intentSubject } from "../../../../platform/intent/intent-subject.js";
import { CREATED_ID_REPLAY, OncePerIntent } from "../../../../platform/intent/once-per-intent.js";
import { Journal } from "../../../../platform/journal/journal.js";
import { Clock } from "../../../../platform/time/clock.js";
import { ActiveWarehousesReader } from "../../../stock/channels/index.js";
import { Shipment } from "../domain/entities/shipment.js";
import { ShipmentRepository } from "../domain/ports/shipment.repository.js";
import { SHIPMENT_FACTS } from "../domain/shipment-facts.js";
import { destinationOf, saveShipment } from "./shipment-support.js";

export interface PlanShipmentPayload {
  readonly reference: string;
  readonly carrier: string | null;
  readonly destinationLocationId: string;
  readonly expectedArrivalOn: string | null;
}

export class PlanShipmentCommand {
  constructor(
    readonly payload: PlanShipmentPayload,
    readonly staffUserId: string,
    readonly intentKey: string,
  ) {}
}

/**
 * Ouvre un conteneur prévu, encore vide, et rend son identifiant
 * (`plan-stock.md`, § 4.4). La destination est un entrepôt en service, lu par
 * la porte du stock ; le double clic est tenu par la clé d'intention.
 */
@CommandHandler(PlanShipmentCommand)
export class PlanShipmentHandler implements ICommandHandler<PlanShipmentCommand, string> {
  constructor(
    private readonly shipments: ShipmentRepository,
    private readonly warehouses: ActiveWarehousesReader,
    private readonly journal: Journal,
    private readonly uow: UnitOfWork,
    private readonly ids: IdGenerator,
    private readonly clock: Clock,
    private readonly intents: OncePerIntent,
  ) {}

  execute(command: PlanShipmentCommand): Promise<string> {
    return this.intents.runSealed(
      {
        actorId: command.staffUserId,
        key: command.intentKey,
        gesture: "folie-shop.shipment.plan",
        subject: intentSubject("folie-shop-shipment", command.payload),
      },
      CREATED_ID_REPLAY,
      (seal) => this.plan(command.payload, seal),
    );
  }

  private async plan(
    payload: PlanShipmentPayload,
    seal: (id: string) => Promise<void>,
  ): Promise<string> {
    const shipment = Shipment.plan({
      id: this.ids.next(),
      reference: payload.reference,
      carrier: payload.carrier,
      destination: await destinationOf(this.warehouses, payload.destinationLocationId),
      expectedArrivalOn: payload.expectedArrivalOn,
      plannedAt: this.clock.now(),
    });
    await this.uow.run(async () => {
      await saveShipment(
        { shipments: this.shipments, journal: this.journal },
        shipment,
        SHIPMENT_FACTS.planned,
        {
          destinationId: shipment.destinationLocationId,
          expectedArrivalOn: shipment.expectedArrivalOn,
        },
      );
      await seal(shipment.id);
    });
    return shipment.id;
  }
}
