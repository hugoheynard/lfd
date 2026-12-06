import { HttpClient, HttpHeaders } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import type { MyShopQuoteView, ShopQuotePayload } from '@lfd/contracts';
import type {
  OpenPlannedColumnPayload,
  PlannedColumnOpened,
  PlannedColumnWritten,
  PlannerView,
  PutPlannedColumnPayload,
} from '@lfd/shop-contracts';
import { firstValueFrom, type Observable } from 'rxjs';

import { AUTH_CONFIG } from '../../auth/auth.config';
import { AuthFacade } from '../../auth/auth.facade';
import { GestureIntents, withIntent } from '../gesture-intents';

/**
 * **Le planificateur, côté réseau** (plan
 * `documentation/commandes/planificateur/plan-planificateur-de-commandes.md`,
 * § 3.2 et § 6.1) — `GET /planner`, l'ouverture, l'écriture et le retrait
 * d'une colonne, et le devis d'une case.
 *
 * La société est celle de l'espace qui s'affiche : l'intercepteur d'espace
 * pose l'en-tête, et le serveur refuse l'espace personnel.
 *
 * L'ouverture est une route « par intention » : la clé tient au jour et au
 * créneau, et se renvoie tant que l'ouverture n'a pas abouti. L'écriture et le
 * retrait sont idempotents par l'état visé.
 */
@Injectable({ providedIn: 'root' })
export class ClientPlanner {
  private readonly http = inject(HttpClient);
  private readonly auth = inject(AuthFacade);
  private readonly intents = new GestureIntents();

  read(from: string): Promise<PlannerView> {
    return this.call((headers) =>
      this.http.get<PlannerView>(this.url(''), { headers, params: { from } }),
    );
  }

  /** Ouvre la colonne d'un jour sur un créneau ; redemander la même rend celle qui existe. */
  async open(payload: OpenPlannedColumnPayload, keepalive = false): Promise<PlannedColumnOpened> {
    // L'écran n'ouvre qu'une colonne qui a son acheminement ; sans lui, le
    // sujet se réduit au jour.
    const window = payload.routing?.window;
    const subject =
      window === undefined ? payload.day : `${payload.day}|${window.start ?? ''}-${window.end}`;
    const key = this.intents.keyFor(subject);
    const opened = await this.call((headers) =>
      this.http.post<PlannedColumnOpened>(this.url('/columns'), payload, {
        headers: withIntent(headers, key),
        keepalive,
      }),
    );
    this.intents.done(subject);
    return opened;
  }

  /**
   * `keepalive` : à la fermeture de l'onglet, le navigateur mène la requête à
   * son terme même si la page disparaît.
   */
  write(
    id: string,
    payload: PutPlannedColumnPayload,
    keepalive = false,
  ): Promise<PlannedColumnWritten> {
    return this.call((headers) =>
      this.http.put<PlannedColumnWritten>(this.url(`/columns/${encodeURIComponent(id)}`), payload, {
        headers,
        keepalive,
      }),
    );
  }

  withdraw(id: string): Promise<void> {
    return this.call((headers) =>
      this.http.delete<void>(this.url(`/columns/${encodeURIComponent(id)}`), { headers }),
    );
  }

  /**
   * Le total HT d'une case, au devis de la boutique — la même arithmétique que
   * la commande (§ 1, règle 2). Indicatif : le prix facturé est celui du jour
   * de la conversion.
   */
  async quote(payload: ShopQuotePayload): Promise<number> {
    const view = await this.call((headers) =>
      this.http.post<MyShopQuoteView>(`${AUTH_CONFIG.apiBaseUrl}/shop/quote/mine`, payload, {
        headers,
      }),
    );
    return view.pretaxCents;
  }

  private async call<T>(send: (headers: HttpHeaders) => Observable<T>): Promise<T> {
    const token = await firstValueFrom(this.auth.accessToken$());
    return firstValueFrom(send(new HttpHeaders({ Authorization: `Bearer ${token}` })));
  }

  private url(path: string): string {
    return `${AUTH_CONFIG.apiBaseUrl}/planner${path}`;
  }
}
