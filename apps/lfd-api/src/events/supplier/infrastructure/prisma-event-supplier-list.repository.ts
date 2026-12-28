import { Injectable } from "@nestjs/common";

import { isUniqueViolation, violatedConstraint } from "../../../platform/database/json-columns.js";
import { PrismaService } from "../../../platform/database/prisma.service.js";
import { EventSupplierList } from "../domain/entities/event-supplier-list.js";
import {
  EventSupplierNameTakenError,
  EventWorkshopTakenError,
} from "../domain/errors/event-supplier-errors.js";
import { EventSupplierListRepository } from "../domain/ports/event-supplier-list.repository.js";
import { eventSupplierColumns, eventSupplierStateFromRow } from "./event-supplier-row.js";

/** L'index partiel qui n'admet qu'un atelier en vigueur ; l'autre unique tient le nom. */
const LIVE_WORKSHOP_INDEX = "supplier_live_workshop_key";

/**
 * La liste dans `events.supplier`. L'agrégat a déjà jugé : une violation
 * d'unicité ici est un geste simultané, traduit dans le refus que l'agrégat
 * aurait rendu une seconde plus tard.
 */
@Injectable()
export class PrismaEventSupplierListRepository extends EventSupplierListRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async load(): Promise<EventSupplierList> {
    const rows = await this.prisma.eventSupplier.findMany();
    return EventSupplierList.rehydrate(rows.map(eventSupplierStateFromRow));
  }

  async save(list: EventSupplierList): Promise<void> {
    for (const { snapshot } of list.touched) {
      const { id, kind, createdBy, createdAt } = snapshot;
      const columns = eventSupplierColumns(snapshot);
      try {
        await this.prisma.eventSupplier.upsert({
          where: { id },
          create: { id, kind, createdBy, createdAt, ...columns },
          update: columns,
        });
      } catch (error: unknown) {
        throw refusalOf(error, snapshot.name);
      }
    }
  }
}

function refusalOf(error: unknown, name: string): unknown {
  if (!isUniqueViolation(error)) {
    return error;
  }
  return violatedConstraint(error) === LIVE_WORKSHOP_INDEX
    ? new EventWorkshopTakenError(null)
    : new EventSupplierNameTakenError(name, false);
}
