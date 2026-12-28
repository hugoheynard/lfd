import type { CollectionBatchView, CollectionProcedureView } from '@lfd/backoffice-contracts';

import { isDeadBatch } from '../../collection-batch-steps';
import { euros, day } from '../../invoice-dossier-format';
import { countOf } from '../../pointage-wording';
import type { ProcedureConfirmData } from '../procedure-confirm-panel/procedure-confirm-panel';

/**
 * Où en est le cycle, en procédure simplifiée. Lu de l'état du serveur, jamais
 * supposé : une étape déjà faite rendrait un refus.
 * - `before_closure` : la période n'est pas close, on lit la prévision ;
 * - `to_emit` : factures, e-mails ou fichier restent à faire ;
 * - `to_send` : le fichier attend d'être téléchargé, ce qui vaut envoi ;
 * - `sent` : il est parti ;
 * - `dead` : annulé, rejeté ou jamais parti, sans fichier qui le remplace ;
 * - `nothing` : rien à faire.
 */
export type SimplifiedStage =
  'before_closure' | 'to_emit' | 'to_send' | 'sent' | 'dead' | 'nothing';

/** Ce que « Émettre » ferait maintenant, dans cet ordre. */
export interface RemainingSteps {
  /** Les factures à émettre ; `0` : aucune. */
  readonly invoices: number;
  /** Les factures émises dont l'e-mail attend. */
  readonly notices: number;
  readonly prepare: boolean;
}

export function remainingSteps(view: CollectionProcedureView): RemainingSteps {
  const { closure, issuableCount, upcomingInvoices, toSendCount } = view.invoices;
  const reached = closure !== null && closure.open && closure.reached;
  return {
    invoices: reached && issuableCount > 0 ? (upcomingInvoices?.toIssue ?? issuableCount) : 0,
    notices: toSendCount ?? 0,
    prepare: view.toPrepare !== null,
  };
}

const isRemaining = (steps: RemainingSteps): boolean =>
  steps.invoices > 0 || steps.notices > 0 || steps.prepare;

/** Les lots vivants de la clôture, dans l'ordre du serveur. */
export function liveBatches(
  view: CollectionProcedureView,
  batches: readonly CollectionBatchView[],
): readonly CollectionBatchView[] {
  const ids = new Set(view.procedureBatches.map((batch) => batch.id));
  return batches.filter((batch) => ids.has(batch.id) && !isDeadBatch(batch));
}

export function simplifiedStage(
  view: CollectionProcedureView,
  live: readonly CollectionBatchView[],
): SimplifiedStage {
  if (live.some((batch) => batch.status === 'constituted')) return 'to_send';
  if (isRemaining(remainingSteps(view))) return 'to_emit';
  if (live.length > 0) return 'sent';
  if (view.procedureBatches.length > 0) return 'dead';
  return view.invoices.closure?.reached === false ? 'before_closure' : 'nothing';
}

/** Ce que la page dit en tête, étape par étape ; `todo` : ce qui reste à émettre. */
export function stageHeading(
  stage: SimplifiedStage,
  todo: string,
): { readonly title: string; readonly subtitle: string } {
  switch (stage) {
    case 'before_closure':
      return {
        title: 'Le cycle court encore',
        subtitle:
          'Le bilan ci-dessous est une prévision : c’est le moment de faire signer un mandat qui manque.',
      };
    case 'to_emit':
      return { title: 'À émettre', subtitle: `Reste : ${todo}.` };
    case 'to_send':
      return {
        title: 'Le fichier est prêt',
        subtitle: 'Le télécharger le marque envoyé : le déposer sur CENET juste après.',
      };
    case 'sent':
      return {
        title: 'Envoyé à la banque',
        subtitle: 'Reste à importer ici le fichier de retour de la banque, s’il y a des rejets.',
      };
    case 'dead':
      return {
        title: 'Ce fichier n’est pas parti',
        subtitle:
          'Annulé, rejeté ou jamais envoyé : ses factures partent avec le fichier de la dernière clôture.',
      };
    case 'nothing':
      return {
        title: 'Rien à faire sur ce cycle',
        subtitle: 'Aucune facture à émettre, aucun fichier à envoyer.',
      };
  }
}

/** Les factures qu'un manque retient : elles ne partent pas avec ce cycle. */
export function retainedCount(view: CollectionProcedureView): number {
  return view.invoices.upcomingInvoices?.retained ?? 0;
}

/** Ce que « Émettre » fera, dit avant de le faire. */
export function emitConfirmation(
  view: CollectionProcedureView,
  toIssueCents: number | null,
): ProcedureConfirmData {
  const steps = remainingSteps(view);
  const retained = retainedCount(view);
  const total = toIssueCents === null || toIssueCents === 0 ? '' : `, ${euros(toIssueCents)}`;
  return {
    title: 'Émettre ce cycle',
    subtitle: view.procedure?.code ?? '',
    lines: [
      ...(steps.invoices > 0
        ? [`${countOf(steps.invoices, 'facture émise', 'factures émises')}${total}.`]
        : []),
      ...(steps.invoices > 0 || steps.notices > 0
        ? ['Les factures qui attendent sont envoyées aux clients par e-mail.']
        : []),
      ...(steps.prepare
        ? ['Le fichier de prélèvement est préparé, et chaque client prélevé reçoit son avis.']
        : []),
    ],
    warning:
      retained === 0
        ? null
        : `${countOf(retained, 'facture retenue ne part', 'factures retenues ne partent')} pas : ` +
          'elles attendront le cycle suivant. Pour les prendre, annuler ici et régler ce qui les retient.',
    attestation: null,
    confirmLabel: retained === 0 ? 'Émettre' : 'Émettre sans elles',
    danger: false,
  };
}

/** « B2B : 12 prélèvements, 11 300,00 €, le 4 janv. 2027 ». */
export function batchSentence(batch: CollectionBatchView): string {
  const when =
    batch.requestedCollectionDay === null ? '' : `, le ${day(batch.requestedCollectionDay)}`;
  return `${batch.scheme} : ${countOf(batch.lineCount, 'prélèvement', 'prélèvements')}, ${euros(batch.totalCents)}${when}`;
}

export function sendConfirmation(
  batches: readonly CollectionBatchView[],
  code: string,
): ProcedureConfirmData {
  return {
    title: 'Télécharger et marquer envoyé',
    subtitle: code,
    lines: batches.map(batchSentence),
    warning:
      'Déposer le fichier sur CENET juste après : dès maintenant, ces factures sont dites prélevées. S’il ne part finalement pas, « Je ne l’ai pas envoyé » les rend à prélever.',
    attestation: null,
    confirmLabel: 'Télécharger et marquer envoyé',
    danger: false,
  };
}

const NOTHING_ON_CENET = 'J’ai vérifié sur CENET : aucune remise n’existe pour ce fichier';

/** Refaire un fichier déjà téléchargé demande d'avoir vérifié : il a pu partir. */
export function redoConfirmation(
  batches: readonly CollectionBatchView[],
  code: string,
): ProcedureConfirmData {
  return {
    title: 'Refaire le fichier',
    subtitle: code,
    lines: [
      'Le fichier prêt est annulé, et un neuf est préparé avec les mandats et les comptes d’aujourd’hui.',
      'Les clients dont le montant ou la date change reçoivent un avis rectifié.',
    ],
    warning: null,
    attestation: wasDownloaded(batches) ? NOTHING_ON_CENET : null,
    confirmLabel: 'Refaire le fichier',
    danger: false,
  };
}

export function wasDownloaded(batches: readonly CollectionBatchView[]): boolean {
  return batches.some((batch) => batch.lastDownloadedAt !== null);
}

export function neverSentConfirmation(batch: CollectionBatchView): ProcedureConfirmData {
  return {
    title: 'Je ne l’ai pas envoyé',
    subtitle: batchSentence(batch),
    lines: ['Ses factures redeviennent à prélever, avec le fichier de la dernière clôture.'],
    warning: 'Si la remise est à la banque, les clients seraient prélevés deux fois.',
    attestation: NOTHING_ON_CENET,
    confirmLabel: 'Il n’est jamais parti',
    danger: true,
  };
}
