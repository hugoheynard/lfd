import { HttpClient } from '@angular/common/http';
import { computed, effect, inject, Injectable, signal, untracked } from '@angular/core';
import type { CartSuggestionView } from '@lfd/contracts';
import { defer, type Observable } from 'rxjs';
import { switchMap } from 'rxjs/operators';

import { AuthFacade } from '../../auth/auth.facade';
import { ProductAudience } from '../audience/product-audience.service';
import { CartEntries, type CartEntry } from '../cart/cart-entries';
import { CartStore } from '../cart/cart.store';
import { StaffCartSuggestion } from '../cart/staff-cart-suggestion.service';
import { ClientContext } from '../client-context.service';
import { contextKeyed, type ContextKey } from '../context-keyed/context-keyed';
import { OrderContextStore } from '../order-context.store';
import { OrderOpeningStore } from '../shop/order-opening.store';
import { suggestionOrigin } from './suggestion-origin';
import { cartSkus, suggestionTarget } from './suggestion-target';

/** Ce que l'après-ajout propose, à quelle entrée il répond, et pour quel espace. */
interface Offer {
  readonly entry: number;
  readonly workspace: string;
  readonly view: CartSuggestionView;
}

/**
 * **L'après-ajout** (RS7) : quand un article entre au panier, la suggestion
 * du staff du PANIER, recalculée avec lui — pas un emplacement de plus, les
 * mêmes règles (`placement` `cart`), la même route.
 *
 * Une demande par entrée (`CartEntries`) : un « + » sur un article déjà
 * présent n'en est pas une. Rien quand le panier est ouvert — sa carte parle
 * déjà —, rien sans règle applicable, rien en SSR (le composant qui le lit
 * n'est chargé qu'à la première entrée). Une entrée plus récente remplace la proposition en cours.
 *
 * Il compte comme le panier : `suggestion_shown` une fois par proposition,
 * `suggestion_clicked` quand la carte ouvre la fiche, `suggestion_added`
 * quand son « + » ajoute (Hugo, 2026-10-18 : deux gestes, deux compteurs) — à
 * la source de la suggestion (`suggestionOrigin`). La première du panier :
 * celle du staff, sinon la calculée (R2), comme la carte du panier les range.
 *
 * Lu par la brique (lot d de `caching-usage/dans-quel-espace-est-le-client.md`) : la
 * demande part avec l'en-tête de l'espace que `ClientContext` affiche, et une
 * proposition lue pour un autre espace n'est pas montrée — même le temps d'une
 * bascule.
 */
@Injectable({ providedIn: 'root' })
export class AfterAddSuggestion {
  private readonly http = inject(HttpClient);
  private readonly auth = inject(AuthFacade);
  private readonly context = inject(ClientContext);
  private readonly order = inject(OrderContextStore);
  /** Une opération montrée seule : une suggestion proposerait un article refusé. */
  private readonly opening = inject(OrderOpeningStore);
  private readonly store = inject(CartStore);
  private readonly entries = inject(CartEntries);
  private readonly cartPick = inject(StaffCartSuggestion);
  private readonly audience = inject(ProductAudience);

  private readonly offer = signal<Offer | null>(null);
  /** Construit à la première entrée (`AfterAddHost`) : il répond aussi à celle-là. */
  private answered = 0;
  private shown = 0;

  /** Une lecture par entrée : la clé n'a pas de part propre, chaque entrée relit. */
  private readonly keyed = contextKeyed((key) => this.load(key));

  /** La proposition en cours — jamais un article déjà au panier, jamais panier ouvert. */
  readonly current = computed(() => {
    const offer = this.offer();
    if (offer === null || this.cartPick.isOpen() || offer.workspace !== this.context.prefix()) {
      return null;
    }
    return (this.store.quantities()[offer.view.sku] ?? 0) === 0 ? offer.view : null;
  });

  constructor() {
    effect(() => {
      const entry = this.entries.latest();
      if (entry !== null && entry.id > this.answered) {
        this.answered = entry.id;
        untracked(() => this.answer(entry));
      }
    });
    effect(() => {
      const offer = this.offer();
      if (offer !== null && this.current() !== null && this.shown !== offer.entry) {
        this.shown = offer.entry;
        untracked(() => this.count(offer.view, 'suggestion_shown'));
      }
    });
  }

  /** Le client ouvre la fiche de l'article suggéré, sans l'ajouter. */
  opened(view: CartSuggestionView): void {
    this.count(view, 'suggestion_clicked');
    this.offer.set(null);
  }

  /** Le client ajoute l'article suggéré par le « + ». */
  taken(view: CartSuggestionView): void {
    this.count(view, 'suggestion_added');
    this.offer.set(null);
  }

  /** Le client ferme le retour, ou il s'éteint de lui-même. */
  dismiss(): void {
    this.offer.set(null);
  }

  private answer(entry: CartEntry): void {
    this.offer.set(null);
    if (this.cartPick.isOpen() || this.opening.publicOperationPath() !== null) {
      return;
    }
    // Reconnu, son espace attendu avant de demander ; visiteur, la route publique.
    const workspace = this.context.prefix();
    if (workspace === null) {
      return;
    }
    void this.fetch(entry, { workspace, own: '' });
  }

  private async fetch(entry: CartEntry, key: ContextKey): Promise<void> {
    try {
      const views = await this.keyed.read(key);
      const view = views[0];
      if (view !== undefined && entry.id === this.answered) {
        this.offer.set({ entry: entry.id, workspace: key.workspace, view });
      }
    } catch {
      // Une suggestion qui échoue ne montre rien : l'ajout, lui, est fait.
    }
  }

  /** L'appel d'une clé, le panier et le jour visé lus à son départ. */
  private load(key: ContextKey): Observable<readonly CartSuggestionView[]> {
    const payload = {
      skus: cartSkus(this.store.quantities()),
      target: suggestionTarget(this.order.choice()),
    };
    return defer(() => import('./staff-suggestion.fetch')).pipe(
      switchMap(({ cartSuggestionsFor }) =>
        cartSuggestionsFor(this.http, payload, this.auth.accessToken$(), key),
      ),
    );
  }

  private count(
    view: CartSuggestionView,
    event: 'suggestion_shown' | 'suggestion_clicked' | 'suggestion_added',
  ): void {
    this.audience.record(view.sku, event, suggestionOrigin(view.reason));
  }
}
