import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import {
  FoldBackLinkComponent,
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldCardComponent,
  FoldDataTableComponent,
  FoldElementTitleComponent,
  FoldEmptyStateComponent,
  FoldLoadingStateComponent,
  FoldPageLayoutComponent,
  type FoldTableColumn,
} from 'fold-ng';

import { PermissionsStore } from '../../../../auth/permissions.store';
import { PanelGesture } from '../../../purchasing/data/gestures';
import { NotifyService } from '../../../../notify.service';
import { StockCountsService } from '../../counts/data/stock-counts.service';
import { ApprovalDecisionCard } from '../approval-decision-card/approval-decision-card';
import {
  type ApprovalRole,
  type ApprovalRow,
  type ApprovalSheet,
  countSheet,
  rowPieces,
  samePieces,
  writeOffSheet,
} from '../data/approval-sheet';
import { StockApprovalsService } from '../data/stock-approvals.service';

interface Loaded {
  readonly sheet: ApprovalSheet;
  readonly role: ApprovalRole;
}

/**
 * **Un inventaire ou une perte à approuver** (`plan-stock.md`, § 5.8) : ses
 * lignes valorisées, et la décision. La route demande
 * `folie_shop_stock_value`.
 *
 * **1 appel** pour une perte ; **2** pour un inventaire quand la personne lit
 * aussi le stock : l'API ne dit pas qui a compté avec la valeur (vérifié le
 * 2026-12-15), seule la fiche de l'inventaire le dit.
 */
@Component({
  selector: 'app-approval-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    ApprovalDecisionCard,
    FoldBackLinkComponent,
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldCardComponent,
    FoldDataTableComponent,
    FoldElementTitleComponent,
    FoldEmptyStateComponent,
    FoldLoadingStateComponent,
    FoldPageLayoutComponent,
    RouterLink,
  ],
  templateUrl: './approval-page.html',
  styleUrl: './approval-page.scss',
})
export class ApprovalPage {
  private readonly api = inject(StockApprovalsService);
  private readonly counts = inject(StockCountsService);
  private readonly permissions = inject(PermissionsStore);
  private readonly notify = inject(NotifyService);
  protected readonly gesture = new PanelGesture();

  /** Les segments `:kind` et `:id` de la route. */
  readonly kind = input.required<string>();
  readonly id = input.required<string>();

  protected readonly state = signal<'loading' | 'error' | 'ready'>('loading');
  private readonly loaded = signal<Loaded | null>(null);
  protected readonly changed = signal(false);
  protected readonly sheet = computed(() => this.loaded()?.sheet ?? null);
  protected readonly role = computed(() => this.loaded()?.role ?? 'unknown');
  protected readonly title = computed(() => {
    const sheet = this.sheet();
    if (sheet === null) {
      return 'Approbation';
    }
    return `${sheet.kind === 'inventaires' ? 'Inventaire' : 'Perte'} ${sheet.reference}`;
  });
  protected readonly canDecide = computed(
    () => this.sheet()?.pending === true && this.permissions.can('folie_shop_stock_value:write'),
  );
  protected readonly canReadStock = computed(() => this.permissions.can('folie_shop_stock:read'));

  protected readonly columns: readonly FoldTableColumn<ApprovalRow>[] = [
    { key: 'bin', label: 'Adresse', value: (row) => row.binCode },
    { key: 'sku', label: 'Référence', value: (row) => row.sku },
    { key: 'name', label: 'Article', value: (row) => row.name },
    { key: 'pieces', label: 'Pièces', numeric: true, value: rowPieces },
    { key: 'value', label: 'Valeur', numeric: true, value: (row) => row.value },
  ];
  protected readonly rowKey = (row: ApprovalRow): string => row.key;

  constructor() {
    effect(() => {
      this.kind();
      this.id();
      untracked(() => void this.load());
    });
  }

  async load(): Promise<void> {
    this.state.set('loading');
    this.changed.set(false);
    try {
      this.loaded.set(await this.read());
      this.state.set('ready');
    } catch {
      this.state.set('error');
    }
  }

  /** Relit d'abord : un inventaire renvoyé puis recompté n'a plus les mêmes écarts. */
  async approve(): Promise<void> {
    const shown = this.sheet();
    if (shown === null) {
      return;
    }
    await this.gesture.run('L’approbation n’a pas pu être enregistrée.', async () => {
      const fresh = await this.read();
      if (!samePieces(shown, fresh.sheet)) {
        this.loaded.set(fresh);
        this.changed.set(true);
        return;
      }
      await (shown.kind === 'inventaires'
        ? this.api.approveCount(shown.id)
        : this.api.approveWriteOff(shown.id));
      this.notify.success('Approuvé : le stock est corrigé.');
      await this.load();
    });
  }

  async refuse(reason: string): Promise<void> {
    const shown = this.sheet();
    if (shown === null) {
      return;
    }
    await this.gesture.run('La décision n’a pas pu être enregistrée.', async () => {
      if (shown.kind === 'inventaires') {
        await this.api.sendBackCount(shown.id, reason);
        this.notify.success('Inventaire renvoyé au comptage.');
      } else {
        await this.api.rejectWriteOff(shown.id, reason);
        this.notify.success('Perte refusée.');
      }
      await this.load();
    });
  }

  private async read(): Promise<Loaded> {
    const me = this.permissions.identity()?.id ?? null;
    if (this.kind() === 'pertes') {
      const view = await this.api.writeOff(this.id());
      return { sheet: writeOffSheet(view), role: view.declaredBy === me ? 'involved' : 'other' };
    }
    const [view, role] = await Promise.all([this.api.count(this.id()), this.countRole(me)]);
    return { sheet: countSheet(view), role };
  }

  /** Sans le droit de lire le stock, ou si sa fiche ne répond pas, on ne sait pas. */
  private async countRole(me: string | null): Promise<ApprovalRole> {
    if (!this.canReadStock()) {
      return 'unknown';
    }
    try {
      const { participants } = await this.counts.one(this.id());
      return participants.some(({ staffUserId }) => staffUserId === me) ? 'involved' : 'other';
    } catch {
      return 'unknown';
    }
  }
}
