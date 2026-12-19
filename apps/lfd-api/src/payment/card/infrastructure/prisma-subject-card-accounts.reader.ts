import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../platform/database/prisma.service.js";
import { SubjectCardAccountsReader } from "../domain/ports/subject-card-accounts.reader.js";

/** Le compte d'un sujet, lu dans `payment.card_payment` (index `(subject_type, subject_id)`). */
@Injectable()
export class PrismaSubjectCardAccountsReader extends SubjectCardAccountsReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async ofIntent(
    subjectType: string,
    subjectId: string,
    providerRef: string,
  ): Promise<string | null> {
    const row = await this.prisma.cardPayment.findFirst({
      where: { subjectType, subjectId, providerRef },
      select: { account: true },
    });
    return row?.account ?? null;
  }

  async latestOf(subjectType: string, subjectId: string): Promise<string | null> {
    const row = await this.prisma.cardPayment.findFirst({
      where: { subjectType, subjectId },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      select: { account: true },
    });
    return row?.account ?? null;
  }
}
