import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import type {
  CollectionBatchView,
  CollectionProcedureView,
  MonthlyInvoiceReportView,
} from '@lfd/backoffice-contracts';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldCardComponent,
  FoldElementTitleComponent,
  FoldPanelHostService,
} from 'fold-ng';

import { NotifyService } from '../../../notify.service';
import { GestureIntents, sentOnce } from '../../../shared/gesture-intents';
import { saveBlob } from '../../../shared/download/save-blob';
import { CollectionBatchGestures } from '../../collection-batch-gestures';
import { CollectionBatchesService } from '../../collection-batches.service';
import { CollectionProcedureService } from '../../collection-procedure.service';
import { instant } from '../../invoice-dossier-format';
import { MonthlyInvoicesService } from '../../monthly-invoices.service';
import { countOf } from '../../pointage-wording';
import { BankReturns } from '../bank-returns/bank-returns';
import { CardInvoiceSignals } from '../card-invoice-signals/card-invoice-signals';
import { ClosureInvoices } from '../closure-invoices/closure-invoices';
import type { ExcludedRow } from '../excluded-row';
import { ExcludedOrders } from '../excluded-orders/excluded-orders';
import { issuedInvoicesSentence } from '../issued-invoices-sentence';
import { PendingBatch } from '../pending-batch/pending-batch';
import {
  ProcedureConfirmPanel,
  type ProcedureConfirmData,
} from '../procedure-confirm-panel/procedure-confirm-panel';
import {
  batchSentence,
  emitConfirmation,
  liveBatches,
  neverSentConfirmation,
  redoConfirmation,
  remainingSteps,
  retainedCount,
  sendConfirmation,
  simplifiedStage,
  stageHeading,
  wasDownloaded,
} from './simplified-steps';

/**
 * **Le cycle de prélèvement sur une page** (`procedure-simplifiee.md`) : où il en
 * est et le geste suivant, le bilan et les factures, le fichier, les retours.
 *
 * « Émettre » enchaîne trois commandes qui existent : les factures, leurs
 * e-mails, le fichier. L'état se relit entre chacune, et l'enchaînement
 * **s'arrête avant le fichier** quand des factures viennent d'être refusées :
 * émises après lui, elles attendraient le cycle suivant.
 *
 * **Télécharger vaut envoi** : le lot passe envoyé, puis son fichier sort. Le
 * serveur refuse l'ordre inverse, qui permettrait deux prélèvements.
 */
@Component({
  selector: 'app-simplified-procedure',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    BankReturns,
    CardInvoiceSignals,
    ClosureInvoices,
    ExcludedOrders,
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldCardComponent,
    FoldElementTitleComponent,
    PendingBatch,
    RouterLink,
  ],
  templateUrl: './simplified-procedure.html',
  styleUrl: './simplified-procedure.scss',
})
export class SimplifiedProcedure {
  readonly view = input.required<CollectionProcedureView>();
  /** Tous les lots de la société ; la page ne garde que ceux de la clôture. */
  readonly batches = input.required<readonly CollectionBatchView[]>();
  readonly exclusions = input<readonly ExcludedRow[]>([]);
  readonly canWrite = input(false);
  /** Relit la procédure et rend l'état frais : l'étape suivante se décide dessus. */
  readonly refresh = input.required<() => Promise<CollectionProcedureView>>();

  readonly settle = output<ExcludedRow>();

  private readonly batchesApi = inject(CollectionBatchesService);
  private readonly procedureApi = inject(CollectionProcedureService);
  private readonly invoicesApi = inject(MonthlyInvoicesService);
  private readonly panels = inject(FoldPanelHostService);
  private readonly notify = inject(NotifyService);
  protected readonly gestures = inject(CollectionBatchGestures);
  private readonly intents = new GestureIntents();

  protected readonly batchSentence = batchSentence;
  protected readonly instant = instant;

  protected readonly live = computed(() => liveBatches(this.view(), this.batches()));
  protected readonly toSend = computed(() =>
    this.live().filter((batch) => batch.status === 'constituted'),
  );
  protected readonly sent = computed(() =>
    this.live().filter((batch) => batch.status === 'deposited'),
  );
  protected readonly stage = computed(() => simplifiedStage(this.view(), this.live()));
  protected readonly retained = computed(() => retainedCount(this.view()));
  protected readonly notConfirmed = computed(() => this.view().invoices.figures.receiptToConfirm);
  protected readonly closure = computed(() => {
    const closure = this.view().invoices.closure;
    return closure?.open === true ? closure : null;
  });
  protected readonly busy = computed(() => this.gestures.pending() !== null);
  /** Les refus de la dernière émission : l'enchaînement s'est arrêté dessus. */
  protected readonly stoppedOn = signal<readonly string[]>([]);

  protected readonly todo = computed(() => {
    const steps = remainingSteps(this.view());
    return [
      ...(steps.invoices > 0
        ? [countOf(steps.invoices, 'facture à émettre', 'factures à émettre')]
        : []),
      ...(steps.notices > 0
        ? [countOf(steps.notices, 'facture à envoyer', 'factures à envoyer')]
        : []),
      ...(steps.prepare ? ['le fichier à préparer'] : []),
    ].join(', ');
  });

  protected readonly heading = computed(() => stageHeading(this.stage(), this.todo()));

  protected countRetained(): string {
    return countOf(this.retained(), 'facture est retenue', 'factures sont retenues');
  }

  protected countNotConfirmed(): string {
    return countOf(
      this.notConfirmed(),
      'commande n’a pas son retrait enregistré',
      'commandes n’ont pas leur retrait enregistré',
    );
  }

  protected async emit(): Promise<void> {
    if (!(await this.confirmed(emitConfirmation(this.view(), await this.amountToIssue())))) return;
    this.stoppedOn.set([]);
    await this.run('emit', async () => {
      let view = this.view();
      const closesAt = view.invoices.closure?.periodClosesAt ?? view.toPrepare?.closesAt ?? null;
      if (closesAt === null) return;
      if (remainingSteps(view).invoices > 0) {
        const report = await this.invoicesApi.issue({
          legalEntityId: view.legalEntityId,
          periodClosesAt: closesAt,
        });
        this.notify.success(issuedInvoicesSentence(report, closesAt));
        view = await this.refresh()();
        if (this.stopsOn(report)) return;
      }
      if (remainingSteps(view).notices > 0) {
        const { legalEntityId } = view;
        await sentOnce(this.intents, `notices:${legalEntityId}@${closesAt}`, (key) =>
          this.procedureApi.sendInvoiceNotices(legalEntityId, closesAt, key),
        );
      }
      if (view.toPrepare !== null) await this.prepare(view.legalEntityId, view.toPrepare.closesAt);
    });
  }

  protected async send(): Promise<void> {
    const batches = this.toSend();
    if (!(await this.confirmed(sendConfirmation(batches, this.code())))) return;
    const { legalEntityId } = this.view();
    const closesAt = batches[0]?.cycleClosesAt;
    if (closesAt === undefined) return;
    await this.run('send', async () => {
      await this.batchesApi.sendClosure(legalEntityId, closesAt);
      this.notify.success('Marqué envoyé : déposer maintenant le fichier sur CENET.');
      // Envoyé et pas téléchargé : l'écran relu offre « Télécharger de nouveau ».
      for (const batch of batches) await this.save(batch);
    });
  }

  protected async redo(): Promise<void> {
    const batches = this.toSend();
    if (!(await this.confirmed(redoConfirmation(batches, this.code())))) return;
    const { legalEntityId } = this.view();
    const closesAt = batches[0]?.cycleClosesAt;
    if (closesAt === undefined) return;
    // Le panneau n'a laissé passer un fichier téléchargé que son attestation cochée.
    const attested = wasDownloaded(batches);
    const subject = `redo:${batches.map((batch) => batch.id).join(',')}`;
    await this.run('redo', async () => {
      await sentOnce(this.intents, subject, (key) =>
        this.batchesApi.redoClosure(legalEntityId, closesAt, attested, key),
      );
      this.notify.success('Fichier refait.');
    });
  }

  protected async neverSent(batch: CollectionBatchView): Promise<void> {
    if (!(await this.confirmed(neverSentConfirmation(batch)))) return;
    await this.run(batch.id, async () => {
      await this.batchesApi.neverSent(batch.id);
      this.notify.success('Noté : ses factures sont de nouveau à prélever.');
    });
  }

  protected async downloadAgain(batch: CollectionBatchView): Promise<void> {
    await this.run(batch.id, () => this.save(batch));
  }

  protected async rejectedByBank(batch: CollectionBatchView): Promise<void> {
    await this.gestures.onGesture(batch, 'rejected-by-bank', async () => {
      await this.refresh()();
    });
  }

  protected async reread(): Promise<void> {
    await this.run('reread', () => Promise.resolve());
  }

  private code(): string {
    return this.view().procedure?.code ?? '';
  }

  /** Le total à émettre, lu du bilan ; `null` : illisible, la confirmation se passe de lui. */
  private async amountToIssue(): Promise<number | null> {
    const closure = this.closure();
    if (closure === null || remainingSteps(this.view()).invoices === 0) return null;
    try {
      const table = await this.procedureApi.invoicesTable(
        this.view().legalEntityId,
        closure.periodClosesAt,
      );
      return table.balance?.forecastCents ?? null;
    } catch {
      return null;
    }
  }

  private stopsOn(report: MonthlyInvoiceReportView): boolean {
    this.stoppedOn.set([...new Set(report.blocked.map((blocked) => blocked.message))]);
    return report.blocked.length > 0;
  }

  private async prepare(legalEntityId: string, closesAt: string): Promise<void> {
    const { batchIds } = await sentOnce(
      this.intents,
      `prepare:${legalEntityId}@${closesAt}`,
      (key) => this.batchesApi.constitute(legalEntityId, key, closesAt),
    );
    this.notify.success(
      batchIds.length === 0
        ? 'Aucun client à prélever sur ce cycle.'
        : 'Fichier prêt, les avis partent aux clients.',
    );
  }

  private async save(batch: CollectionBatchView): Promise<void> {
    const file = await this.batchesApi.file(batch.id);
    saveBlob(file.blob, file.fileName ?? `prelevement-${batch.scheme}.xml`);
  }

  private async confirmed(data: ProcedureConfirmData): Promise<boolean> {
    const answer = await this.panels.open<ProcedureConfirmData, boolean>(ProcedureConfirmPanel, {
      data,
      width: 'md',
    }).closed;
    return answer === true;
  }

  /** Un geste, puis l'état relu — même refusé : une étape a pu aboutir avant le refus. */
  private async run(key: string, gesture: () => Promise<void>): Promise<void> {
    await this.gestures.run(
      key,
      async () => {
        try {
          await gesture();
        } catch (caught) {
          await this.refresh()().catch(() => undefined);
          throw caught;
        }
      },
      async () => {
        await this.refresh()();
      },
    );
  }
}
