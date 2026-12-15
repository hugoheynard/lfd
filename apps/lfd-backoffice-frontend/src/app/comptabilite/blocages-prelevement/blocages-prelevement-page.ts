import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import type { DirectDebitBlockView } from '@lfd/contracts';
import {
  FoldBadgeComponent,
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldCardComponent,
  FoldDataTableCellDirective,
  FoldDataTableComponent,
  FoldEmptyStateComponent,
  FoldIconComponent,
  FoldPageLayoutComponent,
  FoldPanelHostService,
  FoldViewToggleComponent,
  type FoldTableColumn,
  type FoldViewToggleOption,
} from 'fold-ng';

import { formatOrderDate } from '@lfd/b2b-ui/order';
import { httpErrorMessage } from '@lfd/endpoints';

import { PermissionsStore } from '../../auth/permissions.store';
import { NotifyService } from '../../notify.service';
import { DirectDebitBlocksService } from '../direct-debit-blocks.service';
import { BlockDialog, type BlockDialogData } from './block-dialog/block-dialog';

/** Comment les commandes à venir se règlent : au prélèvement, ou par carte tant qu'il est bloqué. */
type SettlementMeans = 'debit' | 'card';

const MEANS: readonly FoldViewToggleOption[] = [
  { value: 'debit', label: 'Prélèvement' },
  { value: 'card', label: 'Carte' },
];

const COLUMNS: readonly FoldTableColumn[] = [
  { key: 'company', label: 'Société' },
  { key: 'means', label: 'Commandes à venir' },
  { key: 'block', label: 'Raison du blocage' },
];

/**
 * **Comptabilité › Blocages du prélèvement** — qui, parmi les clients au crédit
 * mensuel, règle désormais par carte, depuis quand, et pourquoi.
 *
 * Le blocage est un drapeau SÉPARÉ du crédit accordé : la liste ne montre donc
 * que les sociétés qui ont un crédit, bloqué ou non. L'écran ne décide rien —
 * « déjà bloqué », « aucun crédit » sont des refus de l'agrégat, affichés tels
 * que le serveur les rédige.
 *
 * Une seule liste, les bloqués en tête, et un interrupteur par client (décidé
 * par Hugo le 2026-12-15). Bloquer demande sa raison ; débloquer est immédiat.
 *
 * Plan : `documentation/comptabilite/prelevement/blocage-du-prelevement.md`
 */
@Component({
  selector: 'app-blocages-prelevement-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldBadgeComponent,
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldCardComponent,
    FoldDataTableCellDirective,
    FoldDataTableComponent,
    FoldEmptyStateComponent,
    FoldIconComponent,
    FoldPageLayoutComponent,
    FoldViewToggleComponent,
  ],
  templateUrl: './blocages-prelevement-page.html',
  styleUrl: './blocages-prelevement-page.scss',
})
export class BlocagesPrelevementPage {
  private readonly api = inject(DirectDebitBlocksService);
  private readonly panels = inject(FoldPanelHostService);
  private readonly notify = inject(NotifyService);
  private readonly permissions = inject(PermissionsStore);

  protected readonly rows = signal<readonly DirectDebitBlockView[]>([]);
  protected readonly loading = signal(true);
  /** L'échec de la LECTURE — rien à montrer. */
  protected readonly loadError = signal<string | null>(null);
  /** L'échec d'un GESTE — la liste reste à l'écran. */
  protected readonly actionError = signal<string | null>(null);
  /** Les sociétés dont un geste est en vol : un second clic n'écrit rien. */
  private readonly inFlight = new Set<string>();

  protected readonly means = MEANS;
  protected readonly columns = COLUMNS;

  /**
   * Bloquer et débloquer demandent `b2b_deferred_payment_block:write` — pas
   * `b2b_accounting:write`, qui ouvre la comptabilité sans ce geste (Hugo,
   * 2026-09-25). Sans lui, l'interrupteur devient un badge.
   */
  protected readonly canWrite = computed(() =>
    this.permissions.can('b2b_deferred_payment_block:write'),
  );

  /** Les bloqués d'abord ; dans chaque groupe, l'ordre du serveur. */
  protected readonly sorted = computed(() => [
    ...this.rows().filter((row) => row.block !== null),
    ...this.rows().filter((row) => row.block === null),
  ]);

  protected readonly countLabel = computed(() => {
    const blocked = this.rows().filter((row) => row.block !== null).length;
    const total = this.rows().length;
    return blocked === 0
      ? `Aucun prélèvement bloqué sur ${String(total)} client${total > 1 ? 's' : ''}`
      : `${String(blocked)} bloqué${blocked > 1 ? 's' : ''} sur ${String(total)} client${total > 1 ? 's' : ''}`;
  });

  /** Aucune société au crédit : rien à bloquer. */
  protected readonly noCredit = computed(() => !this.loading() && this.rows().length === 0);

  protected readonly rowKey = (row: DirectDebitBlockView): string => row.companyId;

  constructor() {
    void this.load();
  }

  protected async load(): Promise<void> {
    this.loading.set(true);
    this.loadError.set(null);
    try {
      this.rows.set(await this.api.list());
    } catch (caught) {
      this.loadError.set(httpErrorMessage(caught, 'Les blocages sont illisibles.'));
    } finally {
      this.loading.set(false);
    }
  }

  // Le contexte d'un `foldCell` n'est pas typé : on entre par des méthodes qui
  // rendent la ligne typée.
  protected nameOf(row: DirectDebitBlockView): string {
    return row.enseigne !== '' ? row.enseigne : row.raisonSociale;
  }

  protected meansOf(row: DirectDebitBlockView): SettlementMeans {
    return row.block === null ? 'debit' : 'card';
  }

  /** « Bloqué le 20 sept. 2026 par Camille Martin » ; sans nom si l'annuaire ne le connaît plus. */
  protected blockedLine(row: DirectDebitBlockView): string {
    if (row.block === null) return '';
    const by = row.block.blockedBy?.name ?? '';
    return `Bloqué le ${formatOrderDate(row.block.blockedAt)}${by === '' ? '' : ` par ${by}`}`;
  }

  /**
   * L'interrupteur bascule de lui-même au clic. Après le geste, on le remet sur
   * l'état réel : un panneau annulé ou un refus ne doit pas laisser « Carte »
   * affiché sur un client toujours prélevé.
   */
  protected async choose(
    row: DirectDebitBlockView,
    value: string,
    toggle: FoldViewToggleComponent,
  ): Promise<void> {
    if (value === this.meansOf(row) || this.inFlight.has(row.companyId)) return;
    this.inFlight.add(row.companyId);
    try {
      await (value === 'card' ? this.block(row) : this.unblock(row));
    } finally {
      this.inFlight.delete(row.companyId);
      const current = this.rows().find(({ companyId }) => companyId === row.companyId) ?? row;
      toggle.value.set(this.meansOf(current));
    }
  }

  private async block(row: DirectDebitBlockView): Promise<void> {
    const data: BlockDialogData = { companyId: row.companyId, companyName: this.nameOf(row) };
    const done = await this.panels.open<BlockDialogData, boolean>(BlockDialog, {
      data,
      width: 'md',
    }).closed;
    if (done !== true) {
      return;
    }
    this.notify.success(`Prélèvement bloqué pour ${data.companyName}.`);
    await this.reload();
  }

  private async unblock(row: DirectDebitBlockView): Promise<void> {
    this.actionError.set(null);
    try {
      await this.api.unblock(row.companyId);
      this.notify.success(`Prélèvement rétabli pour ${this.nameOf(row)}.`);
      await this.reload();
    } catch (caught) {
      this.actionError.set(httpErrorMessage(caught, "Le prélèvement n'a pas pu être rétabli."));
    }
  }

  /** Relecture après un geste : l'auteur et l'instant sont posés par le serveur. */
  private async reload(): Promise<void> {
    try {
      this.rows.set(await this.api.list());
    } catch (caught) {
      this.actionError.set(httpErrorMessage(caught, 'La liste n’a pas pu être relue.'));
    }
  }
}
