import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  signal,
} from '@angular/core';
import { Router } from '@angular/router';
import { FoldButtonIconComponent, FoldComboboxComponent, FoldIconComponent } from 'fold-ng';

import { PermissionsStore } from '../../auth/permissions.store';
import { GlobalSearchService } from './global-search.service';
import { searchRequestOf } from './search-request';
import {
  anyFailed,
  suggestionsOf,
  type SearchAnswers,
  type SearchSuggestion,
  type SearchTarget,
} from './search-suggestions';

/** En deçà, tout répond : le serveur le refuserait aussi. */
const MIN_LENGTH = 2;
const NO_CLIENT = { companies: [], contacts: [] } as const;
const NO_SALES = { products: [] } as const;
const NO_PRODUCT = { products: [], categories: [] } as const;

/**
 * **La recherche de l'en-tête** : un client, un contact, une commande, une
 * facture, un produit, ses statistiques ou un montant, depuis n'importe quel écran (demandée par Hugo le 2026-12-22). Elle propose, et le
 * choix ouvre la page.
 *
 * Chaque lecture suit son droit, et le champ n'existe que si l'une au moins est
 * ouverte. Ctrl+K ou ⌘K y mène au clavier.
 */
@Component({
  selector: 'app-global-search',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FoldButtonIconComponent, FoldComboboxComponent, FoldIconComponent],
  templateUrl: './global-search.html',
  styleUrl: './global-search.scss',
  host: {
    '[class.is-expanded]': 'expanded()',
    '(document:keydown)': 'onShortcut($event)',
  },
})
export class GlobalSearch {
  private readonly api = inject(GlobalSearchService);
  private readonly router = inject(Router);
  private readonly permissions = inject(PermissionsStore);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  private readonly canOrders = computed(() => this.permissions.can('b2b_orders:read'));
  private readonly canClients = computed(() => this.permissions.can('b2b_companies:read'));
  private readonly canInvoices = computed(() => this.permissions.can('b2b_accounting:read'));
  private readonly canCatalogue = computed(() => this.permissions.can('pim_catalog:read'));
  private readonly canGrowth = computed(() => this.permissions.can('b2b_growth:read'));
  protected readonly available = computed(
    () =>
      this.canOrders() ||
      this.canClients() ||
      this.canInvoices() ||
      this.canCatalogue() ||
      this.canGrowth(),
  );

  /** Sur un écran étroit, le champ n'est qu'une loupe tant qu'on ne l'ouvre pas. */
  protected readonly expanded = signal(false);
  protected readonly query = signal('');
  protected readonly searching = signal(false);
  protected readonly suggestions = signal<readonly SearchSuggestion[]>([]);
  private readonly failed = signal(false);
  /** Le numéro de la dernière saisie : une réponse plus ancienne est jetée. */
  private seq = 0;

  protected readonly emptyText = computed(() => {
    if (this.query().trim().length < MIN_LENGTH) {
      return 'Tapez au moins 2 caractères';
    }
    return this.failed() ? 'La recherche n’a pas abouti. Réessayez.' : 'Aucun résultat';
  });

  /**
   * À chaque frappe : les anciennes propositions ne répondent plus à la saisie,
   * et la recherche paraît en route dès l'accalmie — sans quoi « Aucun
   * résultat » s'afficherait avant d'avoir cherché.
   */
  protected onQuery(text: string): void {
    this.query.set(text);
    this.seq += 1;
    this.suggestions.set([]);
    this.failed.set(false);
    this.searching.set(text.trim().length >= MIN_LENGTH);
  }

  protected async search(text: string): Promise<void> {
    if (text.length < MIN_LENGTH) {
      this.searching.set(false);
      return;
    }
    this.seq += 1;
    const seq = this.seq;
    this.searching.set(true);
    const answers = await this.read(text);
    if (seq !== this.seq) {
      return;
    }
    const suggestions = suggestionsOf(text, answers);
    this.suggestions.set(suggestions);
    this.failed.set(suggestions.length === 0 && anyFailed(answers));
    this.searching.set(false);
  }

  protected go(target: SearchTarget): void {
    this.close();
    void this.router.navigate([...target.commands], { queryParams: target.queryParams });
  }

  protected expand(): void {
    this.expanded.set(true);
    // Le champ n'a sa place qu'après le rendu qui l'ouvre.
    setTimeout(() => this.input()?.focus());
  }

  protected close(): void {
    this.expanded.set(false);
    this.onQuery('');
  }

  protected onShortcut(event: KeyboardEvent): void {
    if (event.key.toLowerCase() === 'k' && (event.metaKey || event.ctrlKey) && this.available()) {
      event.preventDefault();
      this.expand();
    }
  }

  protected readonly sameTarget = (a: SearchTarget, b: SearchTarget): boolean => a.key === b.key;

  private input(): HTMLInputElement | null {
    return this.host.nativeElement.querySelector('input');
  }

  /**
   * Une lecture en échec rend `null` et n'emporte pas les autres. Un montant ne
   * se cherche que là où il y en a un : commandes et factures.
   */
  private async read(typed: string): Promise<SearchAnswers> {
    const request = searchRequestOf(typed);
    const text = 'text' in request ? request.text : null;
    const [clients, catalogue, sales, orders, invoices] = await Promise.all([
      text !== null && this.canClients() ? this.api.clients(text).catch(() => null) : NO_CLIENT,
      text !== null && this.canCatalogue()
        ? this.api.catalogue(text).catch(() => null)
        : NO_PRODUCT,
      text !== null && this.canGrowth() ? this.api.sales(text).catch(() => null) : NO_SALES,
      this.canOrders() ? this.api.orders(request).catch(() => null) : [],
      this.canInvoices() ? this.api.invoices(request).catch(() => null) : [],
    ]);
    return { clients, catalogue, sales, orders, invoices };
  }
}
