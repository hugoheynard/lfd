import { HttpClient } from '@angular/common/http';
import { inject, Injectable, untracked } from '@angular/core';
import type { DeliveryDayWindowsView } from '@lfd/contracts';
import { catchError, type Observable, of, shareReplay, tap } from 'rxjs';

import { AUTH_CONFIG } from '../../auth/auth.config';
import { ShopClock } from './shop-clock';

/**
 * La durée pendant laquelle une réponse réussie se resert sans relire : cinq
 * minutes. Assez pour qu'un même écran, rouvert, ne relise pas ; assez court
 * pour qu'une grille changée au back-office atteigne un onglet resté ouvert.
 * La route n'a pas de cache partagé, et la passation juge de toute façon.
 */
export const DAY_WINDOWS_FRESH_MS = 5 * 60_000;

/** Une lecture gardée, et l'instant de sa réponse — `null` tant qu'elle est en vol. */
interface KeptReading {
  readonly reading: Observable<DeliveryDayWindowsView>;
  readonly answeredAt: Date | null;
}

/**
 * **Les heures qu'on peut demander pour un code postal livré un jour donné**
 * (`GET /delivery-zones/windows`, plan `plan-fenetres-par-zone.md`, § 3.4 bis).
 *
 * En zone générée, la passation refuse toute heure hors de la grille de la
 * zone, pour le pro comme pour le particulier : l'écran propose donc la
 * réponse du serveur telle quelle, jamais une grille recalculée ici. La zone
 * elle-même se résout au serveur, par la règle des frais.
 *
 * Route publique et aveugle à l'appelant : ni espace, ni clé de contexte. Une
 * réponse se garde par code postal et par jour, {@link DAY_WINDOWS_FRESH_MS}
 * sur l'horloge de la boutique ; une lecture en vol se partage.
 *
 * ⚠️ Un échec se lit comme une zone commerciale — l'écran d'avant, sans liste
 * fermée. La passation juge de toute façon, et son refus nomme la faute ;
 * bloquer toute livraison sur une lecture perdue coûterait plus.
 */
@Injectable({ providedIn: 'root' })
export class DeliveryDayWindowsGateway {
  private readonly http = inject(HttpClient);
  private readonly clock = inject(ShopClock);
  private readonly cache = new Map<string, KeptReading>();

  read(postalCode: string, day: string): Observable<DeliveryDayWindowsView> {
    const key = `${postalCode}@${day}`;
    const known = this.cache.get(key);
    if (known !== undefined && this.fresh(known)) {
      return known.reading;
    }
    const fallback: DeliveryDayWindowsView = { zoneId: null, source: 'commercial' };
    const reading = this.http
      .get<DeliveryDayWindowsView>(`${AUTH_CONFIG.apiBaseUrl}/delivery-zones/windows`, {
        params: { postalCode, day },
      })
      .pipe(
        tap(() => {
          this.cache.set(key, { reading, answeredAt: this.now() });
        }),
        catchError(() => {
          // Un échec ne se garde pas : la prochaine ouverture relira.
          this.cache.delete(key);
          return of(fallback);
        }),
        shareReplay(1),
      );
    this.cache.set(key, { reading, answeredAt: null });
    return reading;
  }

  /** En vol, ou répondue il y a moins de {@link DAY_WINDOWS_FRESH_MS}. */
  private fresh(kept: KeptReading): boolean {
    return (
      kept.answeredAt === null ||
      this.now().getTime() - kept.answeredAt.getTime() < DAY_WINDOWS_FRESH_MS
    );
  }

  /**
   * L'heure de la boutique, hors suivi : un écran qui lit dans un `effect` ne
   * doit pas se relancer à chaque minute de l'horloge.
   */
  private now(): Date {
    return untracked(() => this.clock.now());
  }
}
