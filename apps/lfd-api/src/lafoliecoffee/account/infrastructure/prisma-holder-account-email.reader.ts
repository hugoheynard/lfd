import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../platform/database/prisma.service.js";
import { HolderAccountEmailReader } from "../domain/ports/holder-account-email.reader.js";
import { OWNER_ACCOUNT_EMAIL } from "./holder-email.projection.js";

/** Adaptateur Prisma : la même sélection du membre `owner` que les lectures de la fiche. */
@Injectable()
export class PrismaHolderAccountEmailReader extends HolderAccountEmailReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async holderAccountEmailOf(companyId: string): Promise<string | null> {
    const owner = await this.prisma.membership.findFirst({
      where: { companyId, role: OWNER_ACCOUNT_EMAIL.where.role },
      orderBy: OWNER_ACCOUNT_EMAIL.orderBy,
      select: OWNER_ACCOUNT_EMAIL.select,
    });
    return owner?.user.email ?? null;
  }
}
