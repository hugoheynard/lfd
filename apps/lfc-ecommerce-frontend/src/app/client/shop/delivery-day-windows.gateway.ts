import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import type { DeliveryDayWindowsView } from '@lfd/contracts';
import { catchError, type Observable, of, shareReplay } from 'rxjs';

import { AUTH_CONFIG } from '../../auth/auth.config';

/**
 * **Les heures qu'on peut demander pour un code postal livré un jour donné**
 * (`GET /delivery-zones/windows`, plan `plan-fenetres-par-zone.md`, lot Z3).
 *
 * En zone générée, la passation refuse toute heure hors de la grille de la
 * zone, pour le pro comme pour le particulier : l'écran propose donc la
 * réponse du serveur telle quelle, jamais une grille recalculée ici. La zone
 * elle-même se résout au serveur, par la règle des frais.
 *
 * Route publique et aveugle à l'appelant : ni espace, ni clé de contexte. Une
 * réponse se garde le temps de l'onglet par code postal et par jour.
 *
 * ⚠️ Un échec se lit comme une zone commerciale — l'écran d'avant, sans liste
 * fermée. La passation juge de toute façon, et son refus nomme la faute ;
 * bloquer toute livraison sur une lecture perdue coûterait plus.
 */
@Injectable({ providedIn: 'root' })
export class DeliveryDayWindowsGateway {
  private readonly http = inject(HttpClient);
  private readonly cache = new Map<string, Observable<DeliveryDayWindowsView>>();

  read(postalCode: string, day: string): Observable<DeliveryDayWindowsView> {
    const key = `${postalCode}@${day}`;
    const known = this.cache.get(key);
    if (known !== undefined) {
      return known;
    }
    const fallback: DeliveryDayWindowsView = { zoneId: null, source: 'commercial' };
    const reading = this.http
      .get<DeliveryDayWindowsView>(`${AUTH_CONFIG.apiBaseUrl}/delivery-zones/windows`, {
        params: { postalCode, day },
      })
      .pipe(
        catchError(() => {
          // Un échec ne se garde pas : la prochaine ouverture relira.
          this.cache.delete(key);
          return of(fallback);
        }),
        shareReplay(1),
      );
    this.cache.set(key, reading);
    return reading;
  }
}
