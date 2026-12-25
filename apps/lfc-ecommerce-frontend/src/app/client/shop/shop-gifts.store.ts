import { HttpClient } from '@angular/common/http';
import { computed, effect, inject, Injectable, signal, untracked } from '@angular/core';
import type { ShopGiftsView, ShopGiftView } from '@lfd/shop-contracts';
import { catchError, of, type Observable } from 'rxjs';
import { switchMap } from 'rxjs/operators';

import { AUTH_CONFIG } from '../../auth/auth.config';
import { AuthFacade } from '../../auth/auth.facade';
import { ClientContext, VISITOR } from '../client-context.service';
import {
  contextKeyed,
  ContextReadAbandoned,
  type ContextKey,
  workspaceRequestOf,
} from '../context-keyed/context-keyed';
import { ProVisit } from './pro-visit.service';
import { ShopCatalogue } from './shop-catalogue.store';

const NO_GIFTS: ShopGiftsView = [];

/**
 * **Les offres cadeau que la boutique annonce**
 * (`documentation/promotions/plan-cadeaux-de-commande.md`, § 2 bis) — un cidre
 * par galette. Une annonce, jamais une promesse : le devis dit ce que CE panier
 * reçoit, et la passation tranche.
 *
 * Un visiteur lit `/shop/gifts` ; un client reconnu, en espace personnel comme
 * dans une société, lit `/shop/gifts/mine` : le serveur déduit la clientèle de
 * l'espace déclaré. La visite pro ne lit rien : la route publique ne sert que
 * les offres des particuliers.
 *
 * Une offre porte toujours sur les articles d'une opération : sans opération
 * servie, aucune requête ne part. Un échec de lecture vaut « aucune offre » —
 * la boutique vend alors comme sans cadeau.
 */
@Injectable({ providedIn: 'root' })
export class ShopGifts {
  private readonly http = inject(HttpClient);
  private readonly auth = inject(AuthFacade);
  private readonly context = inject(ClientContext);
  private readonly proVisit = inject(ProVisit);
  private readonly catalogue = inject(ShopCatalogue);

  private readonly keyed = contextKeyed<ShopGiftsView>((key) => this.load(key));
  /** Avancé à chaque lecture rangée : la brique n'est pas un signal. */
  private readonly stored = signal(0);

  private readonly key = computed<ContextKey | null>(
    () => {
      const workspace = this.context.prefix();
      if (workspace === null || (workspace === VISITOR && this.proVisit.active())) {
        return null;
      }
      return { workspace, own: '' };
    },
    { equal: (a, b) => a?.workspace === b?.workspace },
  );

  private readonly shown = computed<ShopGiftsView | undefined>(() => {
    this.stored();
    const key = this.key();
    return key === null ? undefined : this.keyed.shown(key);
  });

  /** Les offres de l'espace affiché ont-elles répondu, fût-ce par un échec ? */
  readonly loaded = computed(() => this.shown() !== undefined);

  /** Les offres encore disponibles, la plus ancienne d'abord ; vide tant que rien n'est lu. */
  readonly offers = computed<ShopGiftsView>(() => this.shown() ?? NO_GIFTS);

  constructor() {
    effect(() => {
      if (this.key() !== null && this.catalogue.operations().length > 0) {
        untracked(() => {
          void this.hydrate();
        });
      }
    });
  }

  /**
   * L'offre à annoncer pour ces articles, ou `null` : la première qui en
   * récompense un — une commande n'en reçoit qu'une, la plus ancienne ouverte.
   */
  offerFor(skus: readonly string[]): ShopGiftView | null {
    return this.offers().find((offer) => offer.skus.some((sku) => skus.includes(sku))) ?? null;
  }

  /** Va chercher les offres de la clé affichée, une fois. */
  async hydrate(): Promise<void> {
    const key = this.key();
    if (key !== null && this.shown() === undefined) {
      await this.settle(this.keyed.ensure(key));
    }
  }

  /** Relit les offres : l'une vient de s'épuiser, ou le devis en cite une inconnue. */
  async refresh(): Promise<void> {
    const key = this.key();
    if (key !== null) {
      await this.settle(this.keyed.read(key));
    }
  }

  private async settle(reading: Promise<ShopGiftsView>): Promise<void> {
    try {
      await reading;
      this.stored.update((count) => count + 1);
    } catch (error) {
      if (!(error instanceof ContextReadAbandoned)) {
        throw error;
      }
    }
  }

  private load(key: ContextKey): Observable<ShopGiftsView> {
    return this.read(key).pipe(catchError(() => of(NO_GIFTS)));
  }

  private read(key: ContextKey): Observable<ShopGiftsView> {
    const url = `${AUTH_CONFIG.apiBaseUrl}/shop/gifts`;
    if (key.workspace === VISITOR) {
      return this.http.get<ShopGiftsView>(url, workspaceRequestOf(key));
    }
    return this.auth
      .accessToken$()
      .pipe(
        switchMap((token) =>
          this.http.get<ShopGiftsView>(
            `${url}/mine`,
            workspaceRequestOf(key, { Authorization: `Bearer ${token}` }),
          ),
        ),
      );
  }
}
