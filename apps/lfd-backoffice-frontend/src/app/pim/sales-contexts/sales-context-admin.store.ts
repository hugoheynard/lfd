import { HttpClient } from '@angular/common/http';
import { isPlatformBrowser } from '@angular/common';
import { Injectable, PLATFORM_ID, computed, inject, signal } from '@angular/core';
import type {
  CreateSalesContextPayload,
  SalesContextAdminView,
  UpdateSalesContextPayload,
} from '@lfd/pim-contracts';
import { firstValueFrom } from 'rxjs';

import { API_BASE_URL } from '../data/api';
import { watchPim } from '../data/watch-pim';
import { ListLoadState } from '../data/list-load-state';

/**
 * Le registre des contextes de vente, **vu depuis l'administration**.
 *
 * Distinct de `SalesContextStore`, et la différence n'est pas cosmétique :
 * celui-là ne rend que les contextes EN SERVICE, parce qu'il sert à dessiner la
 * matrice de canaux — une colonne qu'on ne peut pas vendre n'y a rien à faire.
 * Celui-ci rend tout, hors service compris : sinon un contexte désactivé
 * disparaîtrait de l'écran qui sert justement à le regarder.
 *
 * Il ÉCRIT aussi, depuis que le registre est réglable — mais seul l'admin passe :
 * le serveur exige `catalog:write` sur tout ce qui n'est pas un `GET`. Le front
 * cache les gestes, le serveur les refuse ; le second protège, le premier évite
 * d'offrir un bouton qui répondrait 403.
 */
@Injectable({ providedIn: 'root' })
export class SalesContextAdminStore {
  private readonly http = inject(HttpClient);
  private readonly base = inject(API_BASE_URL);
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));

  private readonly state = signal<SalesContextAdminView[]>([]);
  /** Au registre, en service ou non ; les archivés sont à part, avec « Restaurer ». */
  readonly items = computed(() => this.state().filter((context) => !context.archived));
  readonly archivedItems = computed(() => this.state().filter((context) => context.archived));
  private readonly load = new ListLoadState();
  /** Pourquoi la liste est vide — `null` = elle l'est vraiment. */
  readonly loadError = this.load.error;

  constructor() {
    if (this.isBrowser) {
      void this.reload().catch(() => undefined);
      watchPim('pim_settings:read', () => this.refresh());
    }
  }

  /**
   * La relecture en fond, quand le numéro `pim` a bougé. Ne rejette pas et
   * ne touche pas l'erreur de chargement : un échec garde la liste, le tour
   * suivant reposera la question.
   */
  async refresh(): Promise<void> {
    try {
      const items = await firstValueFrom(this.http.get<SalesContextAdminView[]>(this.url('')));
      this.state.set([...items].sort((a, b) => a.position - b.position));
    } catch {
      // La liste reste : le veilleur reposera la question.
    }
  }

  async reload(): Promise<void> {
    await this.load.run(
      () => firstValueFrom(this.http.get<SalesContextAdminView[]>(this.url(''))),
      (items) => this.state.set([...items].sort((a, b) => a.position - b.position)),
    );
  }

  async create(payload: CreateSalesContextPayload): Promise<void> {
    await firstValueFrom(this.http.post<void>(this.url(''), payload));
    await this.reload();
  }

  async update(key: string, payload: UpdateSalesContextPayload): Promise<void> {
    await firstValueFrom(this.http.put<void>(this.url(key), payload));
    await this.reload();
  }

  /** La route garde son `DELETE` : un contexte ne se supprime plus, il s'archive. */
  async archive(key: string): Promise<void> {
    await firstValueFrom(this.http.delete<void>(this.url(key)));
    await this.reload();
  }

  async restore(key: string): Promise<void> {
    await firstValueFrom(this.http.post<void>(this.url(`${key}/restore`), {}));
    await this.reload();
  }

  private url(path: string): string {
    const base = `${this.base}/sales-contexts`;
    return path === '' ? base : `${base}/${path}`;
  }
}
