import { Injectable } from "@nestjs/common";

import { IdGenerator } from "../../../../platform/id/id-generator.js";
import { Clock } from "../../../../platform/time/clock.js";
import {
  EventPurchaseOrders,
  type EventSupplyPlacement,
  type EventSupplyRequest,
} from "../../../channels/commerce/index.js";
import { SupplyOrderFileRepository } from "../../domain/ports/supply-order-file.repository.js";
import { assertSuppliable } from "../../domain/services/supply-judgement.js";
import { SupplySubjects } from "./supply-subjects.js";

/** Ce que la passation du commerce demande aux événements. Rejoint sa transaction. */
@Injectable()
export class SuppliedPurchaseOrders extends EventPurchaseOrders {
  constructor(
    private readonly subjects: SupplySubjects,
    private readonly files: SupplyOrderFileRepository,
    private readonly ids: IdGenerator,
    private readonly clock: Clock,
  ) {
    super();
  }

  async judge({ eventId, purchaseOrderId, day }: EventSupplyRequest): Promise<void> {
    assertSuppliable(await this.subjects.load(eventId, purchaseOrderId), day);
  }

  async attach(placement: EventSupplyPlacement): Promise<void> {
    const { eventId, purchaseOrderId, day, orderId, staffUserId } = placement;
    const subject = await this.subjects.load(eventId, purchaseOrderId);
    assertSuppliable(subject, day);
    const link = { id: this.ids.next(), purchaseOrderId, orderId };
    subject.file.attach(link, subject.linked, { by: staffUserId, at: this.clock.now() });
    await this.files.save(subject.file);
  }
}
