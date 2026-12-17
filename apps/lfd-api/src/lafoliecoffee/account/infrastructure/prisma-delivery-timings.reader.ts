import { deliverySpecsSchema } from "@lfd/contracts";
import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../platform/database/prisma.service.js";
import {
  DeliveryTimingsReader,
  type CompanyDeliveryTiming,
} from "../domain/ports/delivery-timings.reader.js";

/**
 * Des consignes illisibles se DISENT sur leur ligne au lieu de faire échouer la
 * lecture : une adresse abîmée ne doit pas priver de l'export entier.
 */
@Injectable()
export class PrismaDeliveryTimingsReader extends DeliveryTimingsReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async all(): Promise<readonly CompanyDeliveryTiming[]> {
    const rows = await this.prisma.address.findMany({
      where: { kind: "delivery", archivedAt: null, company: { archivedAt: null } },
      orderBy: [{ isDefault: "desc" }, { createdAt: "asc" }],
      select: { companyId: true, label: true, deliverySpecs: true },
    });
    return rows.map((row) => ({
      companyId: row.companyId,
      label: row.label,
      timing: timingOf(row.deliverySpecs),
    }));
  }
}

function timingOf(specs: unknown): CompanyDeliveryTiming["timing"] {
  if (specs === null || specs === undefined) {
    return null;
  }
  const parsed = deliverySpecsSchema.safeParse(specs);
  return parsed.success ? parsed.data : "unreadable";
}
