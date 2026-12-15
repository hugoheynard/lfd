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
import type { FolieShopSupplierDetails, FolieShopSupplierView } from '@lfd/backoffice-contracts';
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
} from 'fold-ng';

import { PermissionsStore } from '../../../auth/permissions.store';
import { NotifyService } from '../../../notify.service';
import { PageGestures } from '../data/gestures';
import { codeLabel, countryName, currencyName } from '../data/iso-names';
import { SuppliersService } from '../data/suppliers.service';
import { SupplierForm } from '../supplier-form/supplier-form';
import { SupplierPacksCard } from '../supplier-packs-card/supplier-packs-card';

type LoadState = 'loading' | 'error' | 'ready';

/**
 * **Un fournisseur** (`documentation/folie-shop/plan-stock.md`, § 4.1–4.2) :
 * son identité, ses cartons, son archivage — qui se défait.
 *
 * À l'ouverture : **2 appels**, le fournisseur et ses cartons.
 */
@Component({
  selector: 'app-supplier-page',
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
    RouterLink,
    SupplierForm,
    SupplierPacksCard,
  ],
  templateUrl: './supplier-page.html',
  styleUrl: './supplier-page.scss',
})
export class SupplierPage {
  private readonly api = inject(SuppliersService);
  private readonly notify = inject(NotifyService);
  private readonly permissions = inject(PermissionsStore);
  protected readonly gestures = new PageGestures();

  /** Le segment `:id` de la route. */
  readonly id = input.required<string>();

  protected readonly state = signal<LoadState>('loading');
  protected readonly supplier = signal<FolieShopSupplierView | null>(null);
  protected readonly canWrite = computed(() => this.permissions.can('folie_shop_purchasing:write'));
  protected readonly editable = computed(
    () => this.canWrite() && this.supplier()?.status === 'active',
  );
  protected readonly country = computed(() => {
    const code = this.supplier()?.countryCode ?? '';
    return codeLabel(code, countryName(code));
  });
  protected readonly currency = computed(() => {
    const code = this.supplier()?.currencyCode ?? '';
    return codeLabel(code, currencyName(code));
  });

  constructor() {
    effect(() => {
      const id = this.id();
      untracked(() => void this.load(id));
    });
  }

  async reload(): Promise<void> {
    await this.load(this.id());
  }

  async change(details: FolieShopSupplierDetails): Promise<void> {
    await this.play('Fournisseur enregistré.', 'Le fournisseur n’a pas pu être enregistré.', () =>
      this.api.change(this.id(), details),
    );
  }

  async archive(): Promise<void> {
    await this.play('Fournisseur archivé.', 'Le fournisseur n’a pas pu être archivé.', () =>
      this.api.archive(this.id()),
    );
  }

  async restore(): Promise<void> {
    await this.play('Fournisseur rouvert.', 'Le fournisseur n’a pas pu être rouvert.', () =>
      this.api.restore(this.id()),
    );
  }

  /** Un geste, puis le fournisseur relu sans vider l'écran. */
  private async play(
    success: string,
    fallback: string,
    gesture: () => Promise<void>,
  ): Promise<void> {
    if (!(await this.gestures.run(success, fallback, gesture))) {
      return;
    }
    try {
      this.supplier.set(await this.api.one(this.id()));
    } catch (error) {
      this.notify.error(error, 'Le fournisseur n’a pas pu être relu : rechargez la page.');
    }
  }

  private async load(id: string): Promise<void> {
    this.state.set('loading');
    try {
      this.supplier.set(await this.api.one(id));
      this.state.set('ready');
    } catch {
      this.state.set('error');
    }
  }
}
