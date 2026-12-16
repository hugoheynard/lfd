import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import type {
  BatchCollectionReturnsView,
  CollectionBatchLineView,
  CollectionBatchView,
} from '@lfd/backoffice-contracts';
import {
  FoldBadgeComponent,
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldCardComponent,
  FoldDataTableCellDirective,
  FoldDataTableComponent,
  FoldElementTitleComponent,
  FoldListboxComponent,
  FoldPageSectionComponent,
  FoldPanelHostService,
  type FoldTableColumn,
} from 'fold-ng';

import { httpErrorMessage } from '@lfd/endpoints';

import { CollectionReturnsService } from '../../collection-returns.service';
import { euros } from '../../invoice-dossier-format';
import {
  ChooseReturnLinePanel,
  type ChooseReturnLinePanelData,
} from '../choose-return-line-panel/choose-return-line-panel';
import { EARLIER_CYCLE_BADGE, earlierCycleSentence } from '../earlier-cycle-wording';
import { ImportReturnsPanel } from '../import-returns-panel/import-returns-panel';
import {
  ResolveReturnPanel,
  type ResolveReturnPanelData,
} from '../resolve-return-panel/resolve-return-panel';
import { ReturnPanel, type ReturnPanelData } from '../return-panel/return-panel';
import { ReturnRows, type ReturnGestureEvent } from '../return-rows/return-rows';
import { periodWithModes } from '../../collection-month-wording';

const COLUMNS: readonly FoldTableColumn[] = [
  { key: 'rank', label: 'Ligne', numeric: true },
  { key: 'debtor', label: 'Débiteur' },
  { key: 'amount', label: 'Prélevé', numeric: true },
  { key: 'action', label: 'Retour' },
];

/**
 * **Les retours de la banque** (plan `retours-bancaires.md`)
 * sur les lots DÉPOSÉS : les lignes du lot choisi, « Signaler un retour » sur
 * celles qui n'en ont pas, la liste des retours et leurs gestes, et l'import
 * d'un fichier de la banque. Un seul lot lu à la fois : l'écran ne multiplie
 * pas les appels par le nombre de lots passés.
 *
 * `actions` à `false` (l'onglet « Retours » de la procédure, 2026-10-23) :
 * l'en-tête de section n'a plus son bouton d'import — l'hôte porte la barre
 * d'actions au-dessus et appelle `importFile()` / `signalByChoice()`, comme
 * `app-pending-batch`. `changed` dit à l'hôte de relire après chaque geste.
 */
@Component({
  selector: 'app-bank-returns',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldBadgeComponent,
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldCardComponent,
    FoldDataTableCellDirective,
    FoldDataTableComponent,
    FoldElementTitleComponent,
    FoldListboxComponent,
    FoldPageSectionComponent,
    ReturnRows,
  ],
  templateUrl: './bank-returns.html',
  styleUrl: './bank-returns.scss',
})
export class BankReturns {
  private readonly api = inject(CollectionReturnsService);
  private readonly panels = inject(FoldPanelHostService);

  /** Les lots déposés, le plus récent d'abord. */
  readonly batches = input.required<readonly CollectionBatchView[]>();
  readonly canWrite = input(false);
  /** Le bouton d'import dans l'en-tête de section ; `false` quand l'hôte porte la barre. */
  readonly actions = input(true);

  /** Un geste a abouti : retour signalé, importé, re-présenté, réglé ou perdu. */
  readonly changed = output();

  protected readonly columns = COLUMNS;
  protected readonly earlierCycleBadge = EARLIER_CYCLE_BADGE;
  protected readonly rowKey = (row: CollectionBatchLineView): string => String(row.rank);

  protected readonly chosenId = signal<string | null>(null);
  protected readonly view = signal<BatchCollectionReturnsView | null>(null);
  protected readonly error = signal<string | null>(null);
  protected readonly pendingId = signal<string | null>(null);

  protected readonly batch = computed(() => {
    const all = this.batches();
    return all.find((batch) => batch.id === this.chosenId()) ?? all[0] ?? null;
  });

  protected readonly options = computed(() =>
    this.batches().map((batch) => ({
      value: batch.id,
      label: `Lot ${periodWithModes(batch.periodLabel, batch.payerModes)} — ${batch.scheme}`,
    })),
  );

  /** Les rangs qui ont déjà leur retour : la ligne ne se signale plus. */
  private readonly returnedRanks = computed(
    () => new Set((this.view()?.returns ?? []).map((item) => item.lineRank)),
  );

  constructor() {
    effect(() => {
      const batch = this.batch();
      if (batch !== null) {
        void this.load(batch.id);
      }
    });
  }

  protected hasReturn(line: CollectionBatchLineView): boolean {
    return this.returnedRanks().has(line.rank);
  }

  protected earlierCycleOf(line: CollectionBatchLineView): string | null {
    return earlierCycleSentence(line.earlierCycle);
  }

  protected amountOf(line: CollectionBatchLineView): string {
    return euros(line.amountCents);
  }

  protected async signalReturn(line: CollectionBatchLineView): Promise<void> {
    const batch = this.batch();
    if (batch === null) {
      return;
    }
    const data: ReturnPanelData = {
      batchId: batch.id,
      rank: line.rank,
      debtorName: line.debtorName,
      amountCents: line.amountCents,
      scheme: batch.scheme,
      reasons: this.view()?.reasons ?? [],
    };
    await this.afterPanel(
      this.panels.open<ReturnPanelData, boolean>(ReturnPanel, { data, width: 'md' }).closed,
    );
  }

  /** « Signaler un retour à la main » : choisir la ligne, puis la saisie habituelle. */
  async signalByChoice(): Promise<void> {
    const data: ChooseReturnLinePanelData = {
      lines: (this.batch()?.lines ?? []).filter((line) => !this.hasReturn(line)),
    };
    const rank = await this.panels.open<ChooseReturnLinePanelData, number>(ChooseReturnLinePanel, {
      data,
      width: 'md',
    }).closed;
    const line = data.lines.find((candidate) => candidate.rank === rank);
    if (line !== undefined) {
      await this.signalReturn(line);
    }
  }

  async importFile(): Promise<void> {
    await this.afterPanel(
      this.panels.open<undefined, boolean>(ImportReturnsPanel, { data: undefined, width: 'lg' })
        .closed,
    );
  }

  protected async onGesture({ item, gesture }: ReturnGestureEvent): Promise<void> {
    if (gesture !== 'represent') {
      const data: ResolveReturnPanelData = { item, gesture };
      await this.afterPanel(
        this.panels.open<ResolveReturnPanelData, boolean>(ResolveReturnPanel, { data, width: 'md' })
          .closed,
      );
      return;
    }
    this.pendingId.set(item.id);
    this.error.set(null);
    try {
      await this.api.represent(item.id);
      await this.load(item.batchId);
      this.changed.emit();
    } catch (caught) {
      this.error.set(httpErrorMessage(caught, 'Le retour n’a pas pu être re-présenté.'));
    } finally {
      this.pendingId.set(null);
    }
  }

  private async afterPanel(closed: Promise<boolean | undefined>): Promise<void> {
    const batch = this.batch();
    if ((await closed) === true && batch !== null) {
      await this.load(batch.id);
      this.changed.emit();
    }
  }

  private async load(batchId: string): Promise<void> {
    try {
      this.view.set(await this.api.ofBatch(batchId));
      this.error.set(null);
    } catch (caught) {
      this.error.set(httpErrorMessage(caught, 'Les retours du lot n’ont pas pu être lus.'));
    }
  }
}
