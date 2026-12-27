import { Injectable } from "@nestjs/common";
import { isPublicLegalForm, toLegalForm } from "@lfd/contracts";

import type { Prisma } from "../../../platform/database/client/client.js";
import { PrismaService } from "../../../platform/database/prisma.service.js";
import { PayerCommitmentRequirements } from "../../orders/domain/ports/payer-commitment-requirements.js";
import { commitmentTimingOf } from "./prisma-chorus-routing.repository.js";
import {
  PRIVATE_PAYER,
  type PayerCommitmentTerms,
} from "../../orders/domain/services/budget-commitment-rule.js";

/** Ce que {@link payerTermsOf} lit d'une société. */
export const PAYER_TERMS_SELECT = {
  formeJuridique: true,
  chorusRouting: {
    select: {
      commitmentRequired: true,
      serviceCodeRequired: true,
      defaultServiceCode: true,
      commitmentTiming: true,
    },
  },
} as const satisfies Prisma.CompanySelect;

type PayerTermsRow = Prisma.CompanyGetPayload<{ select: typeof PAYER_TERMS_SELECT }>;

/** La règle, écrite une fois pour un payeur seul et pour un lot. */
export function payerTermsOf(company: PayerTermsRow): PayerCommitmentTerms {
  const form = toLegalForm(company.formeJuridique);
  if (form === null || !isPublicLegalForm(form)) {
    return PRIVATE_PAYER;
  }
  const routing = company.chorusRouting;
  return {
    kind: "public",
    commitmentRequired: routing?.commitmentRequired ?? false,
    serviceCodeRequired: routing?.serviceCodeRequired ?? false,
    defaultServiceCode: routing?.defaultServiceCode ?? "",
    timing: routing === null ? "at_order" : commitmentTimingOf(routing.commitmentTiming),
  };
}

/**
 * Ce qu'un payeur exige de l'engagement budgétaire, lu là où le compte le
 * range : la forme juridique (la nature publique, P1a) et la fiche Chorus Pro
 * (`company_chorus_routing`). Une société publique sans fiche n'exige rien à
 * la commande : elle peut être active et commander au compte, et c'est
 * l'émission de sa facture qui attend la fiche (`publicRoutingBlockers`).
 */
@Injectable()
export class PrismaPayerCommitmentRequirements extends PayerCommitmentRequirements {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async of(payerCompanyId: string): Promise<PayerCommitmentTerms> {
    const company = await this.prisma.company.findUnique({
      where: { id: payerCompanyId },
      select: PAYER_TERMS_SELECT,
    });
    return company === null ? PRIVATE_PAYER : payerTermsOf(company);
  }
}
