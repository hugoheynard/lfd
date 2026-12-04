import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../platform/database/prisma.service.js";
import {
  PrintableIdentity,
  type PrintableIdentityView,
} from "../../channels/readings/printable-identity.js";
import { PRINTABLE_IDENTITY_SELECT, toPrintableIdentity } from "./printable-identity.mapper.js";

/** Adaptateur Prisma de l'identité imprimable — une ligne, sans verrou. */
@Injectable()
export class PrismaPrintableIdentity extends PrintableIdentity {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async of(legalEntityId: string): Promise<PrintableIdentityView | null> {
    const row = await this.prisma.legalEntity.findUnique({
      where: { id: legalEntityId },
      select: PRINTABLE_IDENTITY_SELECT,
    });
    return row === null ? null : toPrintableIdentity(row);
  }
}
