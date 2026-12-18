import type { MonthlyInvoiceReportView } from '@lfd/backoffice-contracts';

import { day } from '../invoice-dossier-format';
import { periodLastDay } from './closure-invoices/issued-invoice-facts';

/**
 * Le compte rendu d'une émission, en une phrase : ce qui est parti, ce qui
 * est signalé, ce qui l'était déjà — et, en tête, une émission faite après
 * le dernier jour de la période, que le lecteur doit voir d'abord. Les
 * factures carte regroupées se comptent à part : acquittées, rien n'y est dû.
 */
export function issuedInvoicesSentence(
  report: MonthlyInvoiceReportView,
  periodClosesAt: string,
): string {
  const lastDay = periodLastDay(periodClosesAt);
  const late = report.issued.find((issued) => issued.issuedOn > lastDay);
  return (
    (late === undefined ? '' : `Émise(s) en retard, le ${day(late.issuedOn)} — `) +
    `${String(report.issued.length)} facture(s) émise(s), ` +
    `${String(report.blocked.length)} facture(s) signalée(s)` +
    cardGroupedClause(report) +
    (report.alreadyInvoiced > 0
      ? `, ${String(report.alreadyInvoiced)} déjà émise(s) pour cette période.`
      : '.')
  );
}

/** « , 2 acquittée(s) par carte (1 signalée) » — rien quand la clôture n'en a aucune. */
function cardGroupedClause(report: MonthlyInvoiceReportView): string {
  const issued = report.cardGrouped?.issued.length ?? 0;
  const blocked = report.cardGrouped?.blocked.length ?? 0;
  if (issued === 0 && blocked === 0) {
    return '';
  }
  return (
    `, ${String(issued)} acquittée(s) par carte` +
    (blocked === 0 ? '' : ` (${String(blocked)} signalée(s))`)
  );
}
