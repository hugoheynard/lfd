import { instantToLocal } from "@lfd/contracts";
import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../platform/database/prisma.service.js";
import {
  MandateStandingsReader,
  type CompanyDebitPapers,
} from "../../accounting/domain/ports/mandate-standings.reader.js";

/** Un mandat signé l'emporte sur le brouillon qui le remplacera. */
@Injectable()
export class PrismaMandateStandingsReader extends MandateStandingsReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async all(): Promise<ReadonlyMap<string, CompanyDebitPapers>> {
    const [accounts, mandates] = await Promise.all([
      this.prisma.companyBankAccount.findMany({ select: { companyId: true } }),
      this.prisma.paymentMandate.findMany({
        where: { status: { in: ["draft", "active"] } },
        orderBy: { createdAt: "asc" },
        select: { companyId: true, status: true, acceptedAt: true, proofStorageKey: true },
      }),
    ]);
    const papers = new Map<string, CompanyDebitPapers>(
      accounts.map(({ companyId }) => [companyId, { hasBankAccount: true, mandate: null }]),
    );
    for (const mandate of mandates) {
      const known = papers.get(mandate.companyId) ?? { hasBankAccount: false, mandate: null };
      const signed = mandate.status === "active";
      if (!signed && known.mandate?.state === "signed") {
        continue;
      }
      papers.set(mandate.companyId, {
        ...known,
        mandate: {
          state: signed ? "signed" : "drafted",
          signedOn:
            signed && mandate.acceptedAt !== null ? instantToLocal(mandate.acceptedAt).day : null,
          scanned: mandate.proofStorageKey !== null,
        },
      });
    }
    return papers;
  }
}
