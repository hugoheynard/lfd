import { companyDisplayName } from "@lfd/contracts";

import type { PrismaService } from "../../../platform/database/prisma.service.js";
import type { NamedRef } from "../domain/events/journal-names.js";

const NAME_SELECT = { id: true, raisonSociale: true, enseigne: true } as const;

/** Une ligne de `company_separate_invoice_choice`. */
interface ChoiceRow {
  readonly enabled: boolean;
  readonly recordedAt: Date;
  readonly recordedByName: string;
  readonly recordedByRole: string;
}

/** La société réglée, sa ligne, et le principal qui la paie. */
export interface SeparateInvoiceChoiceRows {
  readonly company: NamedRef;
  readonly payer: NamedRef | null;
  /** Elle est aujourd'hui un de nos restaurants. */
  readonly inHouse: boolean;
  readonly choice: ChoiceRow | null;
}

/**
 * Relit la société et son réglage, avec la période `billing` qui la couvre à
 * `at` : début inclus, fin exclue, la borne même du payeur de la passation
 * (`PrismaOrderPayerReader`). `null` : société inconnue.
 */
export async function readSeparateInvoiceChoiceRows(
  prisma: PrismaService,
  companyId: string,
  at: Date,
): Promise<SeparateInvoiceChoiceRows | null> {
  const company = await prisma.company.findUnique({
    where: { id: companyId },
    select: {
      ...NAME_SELECT,
      separateInvoiceChoice: {
        select: { enabled: true, recordedAt: true, recordedByName: true, recordedByRole: true },
      },
      inHouse: { where: { withdrawnAt: null }, select: { id: true }, take: 1 },
      follows: {
        where: {
          aspect: "billing",
          validFrom: { lte: at },
          OR: [{ validTo: null }, { validTo: { gt: at } }],
        },
        select: { parent: { select: NAME_SELECT } },
        take: 1,
      },
    },
  });
  if (company === null) {
    return null;
  }
  const payer = company.follows[0]?.parent;
  return {
    company: namedOf(company),
    payer: payer === undefined ? null : namedOf(payer),
    inHouse: company.inHouse.length > 0,
    choice: company.separateInvoiceChoice,
  };
}

function namedOf(row: {
  readonly id: string;
  readonly raisonSociale: string;
  readonly enseigne: string;
}): NamedRef {
  return { id: row.id, name: companyDisplayName(row) };
}
