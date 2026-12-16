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
import type { FolieShopSupplierInvoiceView } from '@lfd/backoffice-contracts';
import {
  FoldBackLinkComponent,
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldCardComponent,
  FoldDangerZoneComponent,
  FoldElementTitleComponent,
  FoldEmptyStateComponent,
  FoldLoadingStateComponent,
  FoldPageLayoutComponent,
  FoldPanelHostService,
} from 'fold-ng';

import { PermissionsStore } from '../../../../auth/permissions.store';
import { NotifyService } from '../../../../notify.service';
import { PageGestures } from '../../data/gestures';
import { ReasonPanel, type ReasonPanelData } from '../../reason-panel/reason-panel';
import { SupplierInvoicesService } from '../data/supplier-invoices.service';
import { InvoiceDetailsCard } from '../invoice-details-card/invoice-details-card';
import { InvoiceGapsCard } from '../invoice-gaps-card/invoice-gaps-card';
import { InvoiceLinesCard } from '../invoice-lines-card/invoice-lines-card';
import { InvoiceValidationCard } from '../invoice-validation-card/invoice-validation-card';

/**
 * **Une facture fournisseur** (`documentation/folie-shop/plan-stock.md`,
 * § 4.7) : ses lignes rapprochées des commandes, ses écarts, sa validation, et
 * son annulation si elle a été validée par erreur. La route demande
 * `folie_shop_stock_value`.
 *
 * À l'ouverture : **1 appel**. Chaque geste relit la facture : un écart peut
 * changer parce que des pièces arrivent.
 */
@Component({
  selector: 'app-supplier-invoice-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldBackLinkComponent,
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldCardComponent,
    FoldDangerZoneComponent,
    FoldElementTitleComponent,
    FoldEmptyStateComponent,
    FoldLoadingStateComponent,
    FoldPageLayoutComponent,
    InvoiceDetailsCard,
    InvoiceGapsCard,
    InvoiceLinesCard,
    InvoiceValidationCard,
    RouterLink,
  ],
  templateUrl: './supplier-invoice-page.html',
  styleUrl: './supplier-invoice-page.scss',
})
export class SupplierInvoicePage {
  private readonly api = inject(SupplierInvoicesService);
  private readonly panels = inject(FoldPanelHostService);
  private readonly notify = inject(NotifyService);
  private readonly permissions = inject(PermissionsStore);
  protected readonly gestures = new PageGestures();

  /** Le segment `:id` de la route. */
  readonly id = input.required<string>();

  protected readonly state = signal<'loading' | 'error' | 'ready'>('loading');
  protected readonly invoice = signal<FolieShopSupplierInvoiceView | null>(null);
  protected readonly title = computed(() => {
    const invoice = this.invoice();
    return invoice === null ? 'Facture' : `Facture ${invoice.number}`;
  });
  protected readonly canWrite = computed(() =>
    this.permissions.can('folie_shop_stock_value:write'),
  );
  protected readonly canReadPurchasing = computed(() =>
    this.permissions.can('folie_shop_purchasing:read'),
  );
  protected readonly drafting = computed(
    () => this.canWrite() && this.invoice()?.status === 'draft',
  );
  protected readonly hasGaps = computed(
    () => this.invoice()?.lines.some(({ gaps }) => gaps.length > 0) ?? false,
  );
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
      this.notify.error(error, 'La facture n’a pas pu être relue : rechargez la page.');
    }
  }

  /** Refusée, la facture se relit aussi : un écart a pu changer entre-temps. */
  async validate(): Promise<void> {
    if (this.gestures.busy()) {
      return;
    }
    await this.gestures.run('Facture validée.', 'La facture n’a pas pu être validée.', () =>
      this.api.validate(this.id()),
    );
    await this.refresh();
  }

  async abandon(): Promise<void> {
    const done = await this.gestures.run(
      'Brouillon abandonné.',
      'Le brouillon n’a pas pu être abandonné.',
      () => this.api.cancel(this.id()),
    );
    if (done) {
      await this.refresh();
    }
  }

  async reverse(): Promise<void> {
    const done = await this.panels.open<ReasonPanelData, true>(ReasonPanel, {
      data: {
        title: 'Annuler la facture validée',
        subtitle: this.title(),
        explanation:
          'Elle ne compte plus dans ce qui est facturé, et son numéro redevient libre. Ce que sa validation avait changé dans la valeur du stock est corrigé dans l’autre sens. Elle reste écrite, avec votre motif. C’est définitif : pour la refaire, saisissez-la de nouveau.',
        label: 'Pourquoi elle s’annule',
        action: 'Annuler la facture',
        fallback: 'La facture n’a pas pu être annulée.',
        send: (reason) => this.api.reverse(this.id(), reason),
      },
    }).closed;
    if (done === true) {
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
    const invoice = await this.api.one(id);
    if (reading === this.reading) {
      this.invoice.set(invoice);
    }
  }
}
