import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import type { FolieShopColourView, FolieShopListedStatus } from '@lfd/backoffice-contracts';
import {
  FoldButtonComponent,
  FoldCardComponent,
  FoldDataTableCellDirective,
  FoldDataTableComponent,
  FoldEmptyStateComponent,
  FoldIconComponent,
  FoldInputComponent,
  FoldLoadingStateComponent,
  FoldPageLayoutComponent,
  FoldPopoverComponent,
  FoldPopoverTriggerDirective,
  FoldTabPanelComponent,
  FoldTabsComponent,
  type FoldTableColumn,
} from 'fold-ng';

import { PermissionsStore } from '../../auth/permissions.store';
import { NotifyService } from '../../notify.service';
import { ColoursService } from '../data/colours.service';
import { normalizedHex, previewHex } from '../data/hex-colour';
import { inputOf } from '../data/localized-draft';
import { statusTabs } from '../data/reference-status';

type LoadState = 'loading' | 'error' | 'ready';

const COLUMNS: readonly FoldTableColumn<FolieShopColourView>[] = [
  { key: 'swatch', label: 'Pastille' },
  { key: 'name', label: 'Nom', value: (row) => row.name.fr },
  { key: 'hex', label: 'Code', value: (row) => row.hex },
];

/**
 * **Les couleurs** de la Folie Shop (`plan-catalogue.md`, § 5.2) : en service
 * ou archivées, et « Nouvelle couleur » (un nom unique, une pastille
 * `#RRGGBB`) qui mène à la couleur une fois déclarée.
 *
 * À l'ouverture : **1 appel** (la liste de l'onglet). Changer d'onglet en
 * refait un.
 */
@Component({
  selector: 'app-colours-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCardComponent,
    FoldDataTableCellDirective,
    FoldDataTableComponent,
    FoldEmptyStateComponent,
    FoldIconComponent,
    FoldInputComponent,
    FoldLoadingStateComponent,
    FoldPageLayoutComponent,
    FoldPopoverComponent,
    FoldPopoverTriggerDirective,
    FoldTabPanelComponent,
    FoldTabsComponent,
  ],
  templateUrl: './colours-page.html',
  styleUrl: './colours-page.scss',
})
export class ColoursPage {
  private readonly api = inject(ColoursService);
  private readonly notify = inject(NotifyService);
  private readonly router = inject(Router);
  private readonly permissions = inject(PermissionsStore);

  protected readonly columns = COLUMNS;
  protected readonly tabs = statusTabs('Archivées');
  protected readonly rowKey = (row: FolieShopColourView): string => row.id;

  readonly tab = signal<FolieShopListedStatus>('active');
  protected readonly state = signal<LoadState>('loading');
  protected readonly colours = signal<readonly FolieShopColourView[]>([]);
  protected readonly canWrite = computed(() => this.permissions.can('folie_shop_catalogue:write'));

  protected readonly declareOpen = signal(false);
  /** Le popover — publics pour que la spec joue le geste sans le DOM projeté. */
  readonly draftName = signal('');
  readonly draftHex = signal('');
  protected readonly preview = computed(() => previewHex(this.draftHex()));
  protected readonly declaring = signal(false);
  protected readonly canDeclare = computed(
    () => this.draftName().trim() !== '' && this.draftHex().trim() !== '' && !this.declaring(),
  );

  constructor() {
    void this.reload();
  }

  async reload(): Promise<void> {
    this.state.set('loading');
    try {
      this.colours.set(await this.api.list(this.tab()));
      this.state.set('ready');
    } catch {
      this.state.set('error');
    }
  }

  async showTab(tab: FolieShopListedStatus): Promise<void> {
    this.tab.set(tab);
    await this.reload();
  }

  /** Typage du gabarit : `let-row` d'une cellule fold n'est pas typé. */
  protected colourOf(row: FolieShopColourView): FolieShopColourView {
    return row;
  }

  protected open(row: FolieShopColourView): void {
    void this.router.navigate(['/folie-shop/couleurs', row.id]);
  }

  async declare(): Promise<void> {
    if (!this.canDeclare()) {
      return;
    }
    this.declaring.set(true);
    try {
      // Pas de clé d'intention : le nom est unique, une déclaration rejouée
      // bute sur la couleur qu'elle a créée (409) avant toute écriture.
      const created = await this.api.declare(
        inputOf({ fr: this.draftName(), en: '', it: '' }),
        normalizedHex(this.draftHex()),
      );
      this.declareOpen.set(false);
      this.draftName.set('');
      this.draftHex.set('');
      await this.router.navigate(['/folie-shop/couleurs', created.id]);
    } catch (error) {
      this.notify.refused(error, 'La couleur n’a pas pu être déclarée.');
    } finally {
      this.declaring.set(false);
    }
  }
}
