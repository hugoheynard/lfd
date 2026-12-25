import { HttpClient } from '@angular/common/http';
import { computed, inject, Injectable, signal } from '@angular/core';
// Valeurs par le sous-chemin sans zod : le panier est au démarrage (budget `cloudflare`).
import {
  DEFAULT_ORDER_OPENING,
  ordersOpenTo,
  type PublicOrderOpeningView,
} from '@lfd/contracts/shop-values';
import { firstValueFrom } from 'rxjs';

import { AUTH_CONFIG } from '../../auth/auth.config';
import { ClientAudience } from '../client-audience.service';
import { operationPath } from './operation-path';

/**
 * **La boutique prend-elle les commandes de qui regarde ?** — le réglage
 * « Ouverture de la boutique » (`GET /order-opening`, public, 2026-10-09)
 * appliqué à la clientèle de l'écran.
 *
 * Il ne FERME rien : la passation refuse elle-même en 409. Il évite seulement
 * de montrer un bouton de commande qui mène à un refus. Tant que le réglage
 * n'est pas lu, ou si sa lecture échoue, il vaut son défaut ouvert — le
 * serveur garde la porte ; et tant que la clientèle n'est pas connue (un pro
 * dont `/me` n'a pas répondu), on ne dit pas « fermé » à quelqu'un dont on ne
 * sait pas encore s'il l'est.
 */
@Injectable({ providedIn: 'root' })
export class OrderOpeningStore {
  private readonly http = inject(HttpClient);
  private readonly audience = inject(ClientAudience).current;

  private readonly held = signal<PublicOrderOpeningView | null>(null);
  /** La lecture en vol ou aboutie, partagée par tous ses lecteurs ; un échec la rend. */
  private reading: Promise<void> | null = null;

  /** Vrai si la boutique prend les commandes de la clientèle de l'écran. */
  readonly ordersOpen = computed(() => {
    const audience = this.audience();
    return audience === null || ordersOpenTo(this.held() ?? DEFAULT_ORDER_OPENING, audience);
  });

  /**
   * Le premier jour de service (`AAAA-MM-JJ`) posé pour la clientèle de
   * l'écran, ou `null` : aucun, réglage pas lu, ou clientèle inconnue (plan
   * `commandes/passation/ouverture-de-la-boutique.md`). Une date passée est rendue
   * telle quelle : le plus tard des deux avec le premier jour servi la
   * neutralise d'elle-même. Les exemptions ne se voient pas ici —
   * {@link OrderAdmissionStore} les demande au serveur.
   */
  readonly firstServiceDay = computed<string | null>(() => {
    const audience = this.audience();
    const held = this.held();
    if (audience === null || held === null) {
      return null;
    }
    return (audience === 'b2b' ? held.firstServiceDayB2b : held.firstServiceDayB2c) ?? null;
  });

  /**
   * **L'opération montrée seule aux particuliers**, telle que l'équipe l'a
   * posée, quelle que soit la clientèle de l'écran — ou `null` : tout le
   * catalogue, réglage pas lu, ou illisible.
   */
  readonly b2cOperationKey = computed<string | null>(() => this.held()?.b2cOperationKey ?? null);

  /** La page de cette opération si elle vaut pour QUI REGARDE, un particulier ; `null` sinon. */
  readonly publicOperationPath = computed<string | null>(() => {
    const key = this.b2cOperationKey();
    return key !== null && this.audience() === 'b2c' ? operationPath(key) : null;
  });

  /** Relit le réglage : la passation vient de refuser une journée qu'il ne connaissait pas. */
  async reload(): Promise<void> {
    this.reading = null;
    await this.hydrate();
  }

  /**
   * Lit le réglage, une fois : qui demande pendant la lecture attend la même.
   * Un échec laisse le défaut ouvert, et permet de relire.
   */
  hydrate(): Promise<void> {
    this.reading ??= this.read();
    return this.reading;
  }

  private async read(): Promise<void> {
    try {
      this.held.set(
        await firstValueFrom(
          this.http.get<PublicOrderOpeningView>(`${AUTH_CONFIG.apiBaseUrl}/order-opening`),
        ),
      );
    } catch {
      this.reading = null;
    }
  }

  /** Pose un réglage déjà obtenu — les suites s'en servent au lieu de doubler le dépôt. */
  receive(view: PublicOrderOpeningView): void {
    this.reading = Promise.resolve();
    this.held.set(view);
  }
}
