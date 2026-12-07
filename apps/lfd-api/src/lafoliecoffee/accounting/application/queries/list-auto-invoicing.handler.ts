import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";
import type { AutoInvoicingEntityView, AutoInvoicingView } from "@lfd/backoffice-contracts";

import { EntitiesInService } from "../../../../legal-entities/channels/readings/entities-in-service.js";
import { Clock } from "../../../../platform/time/clock.js";
import { AutoInvoicingEntitiesReader } from "../../domain/ports/auto-invoicing-entities.reader.js";
import { BillingModeDatesReader } from "../../domain/ports/billing-mode-dates.reader.js";
import { PayerBillingModesReader } from "../../domain/ports/payer-billing-modes.reader.js";
import { nextInvoicingMoment } from "../../domain/services/auto-invoicing-window.js";
import { readInvoicingCalendar } from "../invoicing-calendar-support.js";
import { ListAutoInvoicingQuery } from "./list-auto-invoicing.query.js";

/**
 * Une ligne par entité en service (`EntitiesInService`, la plus ancienne
 * d'abord), avec l'état lu au même lecteur que le passage de 23h55 : l'écran
 * ne peut pas dire « allumée » d'une entité que le passage ne tenterait pas.
 */
@QueryHandler(ListAutoInvoicingQuery)
export class ListAutoInvoicingHandler implements IQueryHandler<
  ListAutoInvoicingQuery,
  AutoInvoicingView
> {
  constructor(
    private readonly inService: EntitiesInService,
    private readonly enabled: AutoInvoicingEntitiesReader,
    private readonly modeDates: BillingModeDatesReader,
    private readonly payerModes: PayerBillingModesReader,
    private readonly clock: Clock,
  ) {}

  async execute(): Promise<AutoInvoicingView> {
    const now = this.clock.now();
    const [entities, since] = await Promise.all([this.inService.list(), this.enabled.enabled()]);
    const rows: AutoInvoicingEntityView[] = [];
    for (const entity of entities) {
      const calendar = await readInvoicingCalendar(
        { modeDates: this.modeDates, payerModes: this.payerModes },
        entity.id,
      );
      rows.push({
        legalEntityId: entity.id,
        name: entity.name,
        autoInvoicingSince: since.get(entity.id)?.toISOString() ?? null,
        nextInvoicingAt: nextInvoicingMoment(calendar, now).toISOString(),
      });
    }
    return { entities: rows };
  }
}
