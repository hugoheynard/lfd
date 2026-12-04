import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import type { AdminOpenShopCartLineView, AdminOpenShopCartView } from '@lfd/contracts';
import { formatOrderDate } from '@lfd/b2b-ui/order';
import {
  FoldButtonComponent,
  FoldDataTableCellDirective,
  FoldDataTableComponent,
  FoldDataTableRowDetailDirective,
  FoldEmptyStateComponent,
  FoldLinkComponent,
  FoldLoadingStateComponent,
  type FoldTableColumn,
  type FoldTableEmpty,
} from 'fold-ng';

import { OpenShopCartsService } from '../open-shop-carts.service';
import { cartLineLabel, cartSummary, savedAgo } from '../open-shop-cart-words';

type LoadState = 'loading' | 'ready' | 'error';

/** Le plus récent d'abord : c'est l'ordre que le serveur rend. */
const COLUMNS: readonly FoldTableColumn[] = [
  { key: 'company', label: 'Société' },
  { key: 'person', label: 'Composé par', width: '12rem' },
  { key: 'lineCount', label: 'Articles', width: '6rem', align: 'right' },
  { key: 'summary', label: 'Contenu', truncate: true },
  { key: 'savedAt', label: 'Mis à jour', width: '10rem' },
];

const EMPTY: FoldTableEmpty = {
  title: 'Aucun panier en cours',
  subtitle: "Aucun client pro n'a de panier en attente dans la boutique.",
};

/**
 * **Les paniers en cours** des clients pro (demandé par Hugo le 2026-12-04) :
 * ce qu'une société compose dans la boutique et n'a pas encore commandé. On le
 * regarde, on n'y touche pas — le panier reste au client. Une ligne se déplie
 * sur tout son contenu ; la société mène à sa fiche.
 */
@Component({
  selector: 'app-open-shop-carts-list',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldDataTableCellDirective,
    FoldDataTableComponent,
    FoldDataTableRowDetailDirective,
    FoldEmptyStateComponent,
    FoldLinkComponent,
    FoldLoadingStateComponent,
  ],
  templateUrl: './open-shop-carts-list.html',
  styleUrl: './open-shop-carts-list.scss',
})
export class OpenShopCartsList {
  private readonly carts = inject(OpenShopCartsService);
  private readonly router = inject(Router);

  protected readonly state = signal<LoadState>('loading');
  protected readonly rows = signal<readonly AdminOpenShopCartView[]>([]);
  /** L'instant de la lecture : « il y a … » se compte depuis lui. */
  private readonly readAt = signal(Date.now());

  protected readonly columns = COLUMNS;
  protected readonly empty = EMPTY;
  protected readonly rowKey = (cart: AdminOpenShopCartView): string => cart.cartId;

  constructor() {
    void this.load();
  }

  protected async load(): Promise<void> {
    this.state.set('loading');
    try {
      this.rows.set(await this.carts.list());
      this.readAt.set(Date.now());
      this.state.set('ready');
    } catch {
      this.state.set('error');
    }
  }

  protected companyName(cart: AdminOpenShopCartView): string {
    return cart.companyName ?? 'Société inconnue';
  }

  protected summary(cart: AdminOpenShopCartView): string {
    return cartSummary(cart);
  }

  protected ago(cart: AdminOpenShopCartView): string {
    return savedAgo(cart.savedAt, this.readAt());
  }

  protected date(cart: AdminOpenShopCartView): string {
    return formatOrderDate(cart.savedAt);
  }

  protected label(line: AdminOpenShopCartLineView): string {
    return cartLineLabel(line);
  }

  protected openCompany(cart: AdminOpenShopCartView): void {
    void this.router.navigate(['/comptes-clients', cart.companyId, 'dashboard']);
  }
}
