import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  output,
  signal,
} from '@angular/core';
import { Router } from '@angular/router';
import type { AdminOpenShopCartLineView, AdminOpenShopCartView } from '@lfd/contracts';
import { formatOrderDate } from '@lfd/b2b-ui/order';
import { httpErrorMessage } from '@lfd/endpoints';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldDataTableCellDirective,
  FoldDataTableComponent,
  FoldDataTableRowDetailDirective,
  FoldEmptyStateComponent,
  FoldInlineConfirmComponent,
  FoldLinkComponent,
  FoldLoadingStateComponent,
  type FoldTableColumn,
  type FoldTableEmpty,
} from 'fold-ng';

import { PermissionsStore } from '../../auth/permissions.store';
import { OpenShopCartsService } from '../open-shop-carts.service';
import { cartLineLabel, cartPieces, cartSummary, savedAgo } from '../open-shop-cart-words';

type LoadState = 'loading' | 'ready' | 'error';

/** Le plus récent d'abord : c'est l'ordre que le serveur rend. */
const COLUMNS: readonly FoldTableColumn[] = [
  { key: 'company', label: 'Société' },
  { key: 'person', label: 'Composé par', width: '12rem' },
  { key: 'pieces', label: 'Pièces', width: '6rem', align: 'right' },
  { key: 'summary', label: 'Contenu', truncate: true },
  { key: 'savedAt', label: 'Mis à jour', width: '10rem' },
];

/** La colonne du geste, posée seulement pour qui peut modifier les commandes. */
const ACTION_COLUMN: FoldTableColumn = { key: 'actions', label: 'Actions', width: '9rem' };

const EMPTY: FoldTableEmpty = {
  title: 'Aucun panier en cours',
  subtitle: "Aucun client pro n'a de panier en attente dans la boutique.",
};

/**
 * **Les paniers en cours** des clients pro (demandé par Hugo le 2026-12-04) :
 * ce qu'une société compose dans la boutique et n'a pas encore commandé. On le
 * regarde, et qui a `b2b_orders:write` peut le vider après une confirmation
 * en ligne. Une ligne se déplie sur tout son contenu ; la société mène à sa fiche.
 */
@Component({
  selector: 'app-open-shop-carts-list',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldCalloutComponent,
    FoldDataTableCellDirective,
    FoldDataTableComponent,
    FoldDataTableRowDetailDirective,
    FoldEmptyStateComponent,
    FoldInlineConfirmComponent,
    FoldInlineConfirmComponent,
    FoldLinkComponent,
    FoldLoadingStateComponent,
  ],
  templateUrl: './open-shop-carts-list.html',
  styleUrl: './open-shop-carts-list.scss',
})
export class OpenShopCartsList {
  private readonly carts = inject(OpenShopCartsService);
  private readonly router = inject(Router);
  private readonly permissions = inject(PermissionsStore);

  /** Un panier vient d'être vidé : la page relit sa pastille. */
  readonly emptied = output<void>();

  protected readonly state = signal<LoadState>('loading');
  protected readonly rows = signal<readonly AdminOpenShopCartView[]>([]);
  /** L'instant de la lecture : « il y a … » se compte depuis lui. */
  private readonly readAt = signal(Date.now());

  protected readonly canEmpty = computed(() => this.permissions.can('b2b_orders:write'));
  protected readonly columns = computed(() =>
    this.canEmpty() ? [...COLUMNS, ACTION_COLUMN] : COLUMNS,
  );
  /** Le panier en cours de vidage, pour n'occuper que son bouton. */
  protected readonly emptying = signal<string | null>(null);
  protected readonly emptyError = signal<string | null>(null);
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

  protected async emptyCart(cart: AdminOpenShopCartView): Promise<void> {
    this.emptying.set(cart.cartId);
    this.emptyError.set(null);
    try {
      await this.carts.empty(cart.cartId);
      this.rows.update((rows) => rows.filter((row) => row.cartId !== cart.cartId));
      this.emptied.emit();
      void this.reload();
    } catch (error: unknown) {
      this.emptyError.set(
        httpErrorMessage(error, `Le panier de ${this.companyName(cart)} n'a pas pu être vidé.`),
      );
    } finally {
      this.emptying.set(null);
    }
  }

  /** Relit la liste sans repasser par l'état de chargement : le tableau reste. */
  private async reload(): Promise<void> {
    try {
      this.rows.set(await this.carts.list());
      this.readAt.set(Date.now());
    } catch {
      // La ligne vidée est déjà retirée ; une relecture manquée ne change rien d'autre.
    }
  }

  protected companyName(cart: AdminOpenShopCartView): string {
    return cart.companyName ?? 'Société inconnue';
  }

  protected summary(cart: AdminOpenShopCartView): string {
    return cartSummary(cart);
  }

  protected pieces(cart: AdminOpenShopCartView): number {
    return cartPieces(cart);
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
