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
import type { FolieShopSupplierReturnView } from '@lfd/backoffice-contracts';
import {
  FoldBackLinkComponent,
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldCardComponent,
  FoldDangerZoneComponent,
  FoldElementTitleComponent,
  FoldEmptyStateComponent,
  FoldFieldComponent,
  FoldFieldListComponent,
  FoldLoadingStateComponent,
  FoldPageLayoutComponent,
  FoldPanelHostService,
} from 'fold-ng';

import { PermissionsStore } from '../../../../auth/permissions.store';
import { NotifyService } from '../../../../notify.service';
import { expectedDayLabel } from '../../../stock/data/incoming-stock';
import { PageGestures } from '../../data/gestures';
import { ReasonPanel, type ReasonPanelData } from '../../reason-panel/reason-panel';
import {
  CreditReturnPanel,
  type CreditReturnPanelData,
} from '../credit-return-panel/credit-return-panel';
import { RETURN_STATUS_LABELS } from '../data/return-words';
import { SupplierReturnsService } from '../data/supplier-returns.service';
import { ReturnLinesCard } from '../return-lines-card/return-lines-card';
import { ReturnValueCard } from '../return-value-card/return-value-card';
import { ShipReturnPanel, type ShipReturnPanelData } from '../ship-return-panel/ship-return-panel';

const ON_DAY = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'long', timeZone: 'Europe/Paris' });

/**
 * **Un retour au fournisseur** (`documentation/folie-shop/plan-stock.md`,
 * § 4.8) : ce qui repart, son expédition, puis la réponse du fournisseur — un
 * avoir ou un refus. La valeur et l'avoir ne se montrent, et ne s'appellent,
 * que sous `folie_shop_stock_value`.
 *
 * À l'ouverture : **1 appel**, et 1 pour la valeur sous son droit une fois le
 * retour expédié.
 */
@Component({
  selector: 'app-supplier-return-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldBackLinkComponent,
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldCardComponent,
    FoldDangerZoneComponent,
    FoldElementTitleComponent,
    FoldEmptyStateComponent,
    FoldFieldComponent,
    FoldFieldListComponent,
    FoldLoadingStateComponent,
    FoldPageLayoutComponent,
    ReturnLinesCard,
    ReturnValueCard,
    RouterLink,
  ],
  templateUrl: './supplier-return-page.html',
  styleUrl: './supplier-return-page.scss',
})
export class SupplierReturnPage {
  private readonly api = inject(SupplierReturnsService);
  private readonly panels = inject(FoldPanelHostService);
  private readonly notify = inject(NotifyService);
  private readonly permissions = inject(PermissionsStore);
  private readonly gestures = new PageGestures();

  /** Le segment `:id` de la route. */
  readonly id = input.required<string>();

  protected readonly state = signal<'loading' | 'error' | 'ready'>('loading');
  protected readonly current = signal<FolieShopSupplierReturnView | null>(null);
  protected readonly title = computed(() => {
    const current = this.current();
    return current === null ? 'Retour' : `Retour ${current.reference}`;
  });
  protected readonly status = computed(() => {
    const status = this.current()?.status;
    return status === undefined ? '' : RETURN_STATUS_LABELS[status];
  });
  protected readonly canWrite = computed(() => this.permissions.can('folie_shop_purchasing:write'));
  protected readonly canSeeValue = computed(() =>
    this.permissions.can('folie_shop_stock_value:read'),
  );
  protected readonly canCredit = computed(() =>
    this.permissions.can('folie_shop_stock_value:write'),
  );
  protected readonly shippedOn = computed(() => {
    const at = this.current()?.shippedAt ?? null;
    return at === null ? null : ON_DAY.format(new Date(at));
  });
  protected readonly creditLabel = computed(() => {
    const credit = this.current()?.credit ?? null;
    return credit === null ? null : `${credit.number}, du ${expectedDayLabel(credit.issuedOn)}`;
  });
  private reading = 0;

  constructor() {
    effect(() => {
      const id = this.id();
      untracked(() => void this.load(id));
    });
  }

  async reload(): Promise<void> {
    await this.load(this.id());
  }

  /** Relit sans vider l'écran. */
  async refresh(): Promise<void> {
    try {
      await this.read(this.id());
    } catch (error) {
      this.notify.error(error, 'Le retour n’a pas pu être relu : rechargez la page.');
    }
  }

  async ship(supplierReturn: FolieShopSupplierReturnView): Promise<void> {
    await this.panels.open<ShipReturnPanelData, true>(ShipReturnPanel, {
      data: { supplierReturn },
    }).closed;
    // Même refermé sans expédier : il a pu changer, ou la réponse se perdre.
    await this.refresh();
  }

  async credit(supplierReturn: FolieShopSupplierReturnView): Promise<void> {
    await this.panels.open<CreditReturnPanelData, true>(CreditReturnPanel, {
      data: { supplierReturn },
    }).closed;
    await this.refresh();
  }

  async refuse({ id, reference }: FolieShopSupplierReturnView): Promise<void> {
    await this.panels.open<ReasonPanelData, true>(ReasonPanel, {
      data: {
        title: 'Constater le refus',
        subtitle: `Retour ${reference}`,
        explanation:
          'Le fournisseur ne rend rien : toute la valeur des pièces sorties est comptée en perte. Un retour ne se solde qu’une fois : c’est définitif.',
        label: 'Ce que le fournisseur a répondu',
        action: 'Solder sans avoir',
        fallback: 'Le refus n’a pas pu être enregistré.',
        send: (reason) => this.api.refuse(id, reason),
      },
    }).closed;
    await this.refresh();
  }

  async abandon(): Promise<void> {
    const done = await this.gestures.run(
      'Retour abandonné.',
      'Le retour n’a pas pu être abandonné.',
      () => this.api.cancel(this.id()),
    );
    if (done) {
      await this.refresh();
    }
  }

  private async load(id: string): Promise<void> {
    this.state.set('loading');
    try {
      await this.read(id);
      this.state.set('ready');
    } catch {
      this.state.set('error');
    }
  }

  private async read(id: string): Promise<void> {
    this.reading += 1;
    const reading = this.reading;
    const supplierReturn = await this.api.one(id);
    if (reading === this.reading) {
      this.current.set(supplierReturn);
    }
  }
}
