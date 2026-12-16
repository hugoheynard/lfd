import { instantToLocal, type BudgetCommitmentView } from '@lfd/contracts';
import type { MonthlyInvoiceView } from '@lfd/backoffice-contracts';

import { budgetCommitmentLabel } from '../../../commandes/budget-commitment';
import { dueCell } from '../../chorus-due-wording';
import { day } from '../../invoice-dossier-format';

/** Ce que la clôture sait d'une facture émise, et que sa ligne ajoute. */
export interface IssuedInvoiceFacts {
  /** L'échéance, ou l'état Chorus qui en tient lieu. */
  readonly due: string;
  /** « Émise en retard, le … » ; `null` : émise dans sa période. */
  readonly late: string | null;
  /** « n° 1300012345 · service SRV-01 » ; `null` sans engagement. */
  readonly commitment: string | null;
  /** Les bons laissés hors d'elle, nommés ; `null` : aucun. */
  readonly unbillable: string | null;
}

/** `AAAA-MM-JJ` — le dernier jour (Paris) de la période : la veille de sa clôture. */
export function periodLastDay(periodClosesAtIso: string): string {
  return instantToLocal(new Date(new Date(periodClosesAtIso).getTime() - 1)).day;
}

/**
 * Une facture émise après le dernier jour de sa période porte le jour réel de
 * son émission — jamais antidatée : l'écran le dit, la période reste la même.
 *
 * @param lastDay `AAAA-MM-JJ`, la veille de la clôture (R3).
 */
export function lateSentence(issuedOn: string, lastDay: string): string | null {
  return issuedOn > lastDay ? `Émise en retard, le ${day(issuedOn)}` : null;
}

/** L'engagement d'une facture, ou son seul numéro quand elle est à venir ; `null` sans. */
export function commitmentLabel(
  commitment: BudgetCommitmentView | undefined,
  upcomingNumber: string | null = null,
): string | null {
  return (
    budgetCommitmentLabel(commitment) ?? (upcomingNumber === null ? null : `n° ${upcomingNumber}`)
  );
}

/** Les faits des factures émises d'une clôture, par numéro. */
export function issuedFactsByNumber(
  invoices: readonly MonthlyInvoiceView[],
  periodClosesAtIso: string,
): ReadonlyMap<string, IssuedInvoiceFacts> {
  const lastDay = periodLastDay(periodClosesAtIso);
  return new Map(
    invoices.map((invoice) => [
      invoice.number,
      {
        due: dueCell(invoice.dueOn, invoice.chorus),
        late: lateSentence(invoice.issuedOn, lastDay),
        commitment: commitmentLabel(invoice.budgetCommitment),
        unbillable:
          invoice.unbillableOrders.length === 0
            ? null
            : `Bons non facturables, laissés hors de la facture : ${invoice.unbillableOrders.join(', ')}`,
      },
    ]),
  );
}
