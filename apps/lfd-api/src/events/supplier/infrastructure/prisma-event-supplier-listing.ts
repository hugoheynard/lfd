import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../platform/database/prisma.service.js";
import type { EventSupplierState } from "../domain/entities/event-supplier.js";
import { EventSupplierListing } from "../domain/ports/event-supplier-listing.js";
import { eventSupplierStateFromRow } from "./event-supplier-row.js";

/** La liste en lecture, dans `events.supplier`, triée comme on la lit en français. */
@Injectable()
export class PrismaEventSupplierListing extends EventSupplierListing {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async listed(): Promise<readonly EventSupplierState[]> {
    const rows = await this.prisma.eventSupplier.findMany();
    return rows
      .map(eventSupplierStateFromRow)
      .sort((left, right) => left.name.localeCompare(right.name, "fr", { sensitivity: "base" }));
  }
}
