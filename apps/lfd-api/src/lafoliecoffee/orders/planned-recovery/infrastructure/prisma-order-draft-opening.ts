import type { OrderDraftPayload } from "@lfd/contracts";
import { Injectable } from "@nestjs/common";

import { isUniqueViolation } from "../../../../platform/database/json-columns.js";
import { PrismaService } from "../../../../platform/database/prisma.service.js";
import {
  OrderDraftOpening,
  type OrderDraftOpeningOutcome,
} from "../domain/ports/order-draft-opening.js";

/**
 * `OrderDraftOpening` sur `order_drafts` : un `create`, que l'unicité du
 * brouillon par société refuse quand il y en a un — jamais l'`upsert` du `PUT`.
 * L'auteur du brouillon en place ne se relit qu'après le refus, pour le nommer.
 */
@Injectable()
export class PrismaOrderDraftOpening extends OrderDraftOpening {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async open(
    companyId: string,
    payload: OrderDraftPayload,
    savedByStaffId: string,
  ): Promise<OrderDraftOpeningOutcome> {
    try {
      const row = await this.prisma.orderDraft.create({
        data: { companyId, payload, savedByStaffId },
        select: { updatedAt: true, savedByStaffId: true },
      });
      return {
        kind: "opened",
        draft: {
          ...payload,
          companyId,
          savedAt: row.updatedAt.toISOString(),
          savedByStaffId: row.savedByStaffId,
        },
      };
    } catch (error) {
      if (!isUniqueViolation(error)) {
        throw error;
      }
      const taken = await this.prisma.orderDraft.findUnique({
        where: { companyId },
        select: { savedByStaffId: true },
      });
      return { kind: "taken", savedByStaffId: taken?.savedByStaffId ?? null };
    }
  }
}
